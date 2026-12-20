const DEFAULT_UPSTREAMS = [
  'https://cloudflare-dns.com/dns-query',
  'https://dns.google/dns-query',
  'https://dns10.quad9.net/dns-query',
];
const MAX_DNS_MESSAGE_SIZE = 65535;
const MAX_QUESTIONS = 4;
const UPSTREAM_TIMEOUT_MS = 2500;
const UPSTREAM_HEDGE_DELAY_MS = 180;

function securityHeaders(extra = {}) {
  return {
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'strict-transport-security': 'max-age=31536000; includeSubDomains',
    ...extra,
  };
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: securityHeaders({
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'access-control-allow-origin': '*',
    }),
  });
}

function decodeBase64Url(value) {
  if (!value || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4);
  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

function corsHeaders() {
  return securityHeaders({
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'content-type, accept',
    'access-control-max-age': '86400',
  });
}

function readDnsName(packet, start) {
  let offset = start;
  let nextOffset = null;
  let jumps = 0;
  const labels = [];

  while (offset < packet.length) {
    const length = packet[offset];
    if (length === 0) {
      return { labels, nextOffset: nextOffset === null ? offset + 1 : nextOffset };
    }

    if ((length & 0xc0) === 0xc0) {
      if (offset + 1 >= packet.length) return null;
      const pointer = ((length & 0x3f) << 8) | packet[offset + 1];
      if (pointer >= packet.length || ++jumps > 16) return null;
      if (nextOffset === null) nextOffset = offset + 2;
      offset = pointer;
      continue;
    }

    if ((length & 0xc0) !== 0 || length > 63 || offset + 1 + length > packet.length) return null;
    labels.push(Array.from(packet.subarray(offset + 1, offset + 1 + length)));
    offset += length + 1;
  }
  return null;
}

function dnsQuestions(packet) {
  if (packet.byteLength < 12) return null;
  const count = (packet[4] << 8) | packet[5];
  if (count < 1 || count > MAX_QUESTIONS) return null;

  const questions = [];
  let offset = 12;
  for (let i = 0; i < count; i += 1) {
    const name = readDnsName(packet, offset);
    if (!name || name.nextOffset + 4 > packet.length) return null;
    const type = (packet[name.nextOffset] << 8) | packet[name.nextOffset + 1];
    const klass = (packet[name.nextOffset + 2] << 8) | packet[name.nextOffset + 3];
    questions.push({ labels: name.labels, type, klass });
    offset = name.nextOffset + 4;
  }
  return questions;
}

function isValidDnsQuery(packet) {
  if (!(packet instanceof Uint8Array) || packet.byteLength < 12 || packet.byteLength > MAX_DNS_MESSAGE_SIZE) return false;
  const flags = (packet[2] << 8) | packet[3];
  const opcode = (flags >> 11) & 0x0f;
  return (flags & 0x8000) === 0 && opcode === 0 && dnsQuestions(packet) !== null;
}

function isValidDnsResponse(query, response) {
  if (!(response instanceof Uint8Array) || response.byteLength < 12 || response.byteLength > MAX_DNS_MESSAGE_SIZE) return false;
  const queryFlags = (query[2] << 8) | query[3];
  const responseFlags = (response[2] << 8) | response[3];
  if ((response[2] & 0x80) === 0) return false;
  if (query[0] !== response[0] || query[1] !== response[1]) return false;
  if (((queryFlags >> 11) & 0x0f) !== ((responseFlags >> 11) & 0x0f)) return false;

  const queryQuestions = dnsQuestions(query);
  const responseQuestions = dnsQuestions(response);
  if (!queryQuestions || !responseQuestions || queryQuestions.length !== responseQuestions.length) return false;
  return JSON.stringify(queryQuestions) === JSON.stringify(responseQuestions);
}

function getUpstreams(env) {
  let configured = env.UPSTREAMS;
  if (typeof configured === 'string') {
    configured = configured.split(',').map((value) => value.trim()).filter(Boolean);
  }
  if (!Array.isArray(configured) || configured.length === 0) configured = DEFAULT_UPSTREAMS;

  const filtered = [...new Set(configured.filter((value) => {
    if (typeof value !== 'string') return false;
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password;
    } catch {
      return false;
    }
  }))];
  return filtered.length ? filtered : DEFAULT_UPSTREAMS;
}

async function fetchDnsAnswer(fetcher, upstream, packet, signal) {
  const result = await fetcher(upstream, {
    method: 'POST',
    headers: {
      accept: 'application/dns-message',
      'content-type': 'application/dns-message',
    },
    body: packet,
    redirect: 'error',
    signal,
  });

  if (!result.ok) throw new Error('upstream HTTP error');
  const contentType = (result.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (contentType !== 'application/dns-message') throw new Error('upstream returned an unexpected content type');

  const body = new Uint8Array(await result.arrayBuffer());
  if (!isValidDnsResponse(packet, body)) throw new Error('upstream returned an invalid DNS response');
  return body;
}

async function fetchFastestDnsAnswer(fetcher, upstreams, packet) {
  return new Promise((resolve, reject) => {
    const attempts = [];
    let nextIndex = 0;
    let active = 0;
    let settled = false;
    let hedgeTimer = null;
    let lastError = new Error('All DNS upstreams failed');

    const clearAttempts = (winner) => {
      if (hedgeTimer !== null) {
        clearTimeout(hedgeTimer);
        hedgeTimer = null;
      }
      for (const attempt of attempts) {
        clearTimeout(attempt.timeout);
        if (attempt.controller !== winner) attempt.controller.abort('another upstream answered first');
      }
    };

    const maybeReject = () => {
      if (!settled && active === 0 && nextIndex >= upstreams.length) {
        settled = true;
        clearAttempts(null);
        reject(lastError);
      }
    };

    const launch = () => {
      if (settled || nextIndex >= upstreams.length) return;
      if (hedgeTimer !== null) {
        clearTimeout(hedgeTimer);
        hedgeTimer = null;
      }

      const upstream = upstreams[nextIndex++];
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort('upstream timeout'), UPSTREAM_TIMEOUT_MS);
      attempts.push({ controller, timeout });
      active += 1;

      fetchDnsAnswer(fetcher, upstream, packet, controller.signal)
        .then((body) => {
          if (settled) return;
          settled = true;
          clearAttempts(controller);
          resolve({ body, upstream });
        })
        .catch((error) => {
          clearTimeout(timeout);
          active -= 1;
          lastError = error;
          if (settled) return;
          if (nextIndex < upstreams.length) launch();
          else maybeReject();
        });

      if (nextIndex < upstreams.length) {
        hedgeTimer = setTimeout(() => {
          hedgeTimer = null;
          launch();
        }, UPSTREAM_HEDGE_DELAY_MS);
      }
    };

    launch();
  });
}


async function handleDnsQuery(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders() });
  if (request.method !== 'GET' && request.method !== 'POST') {
    return new Response('Method not allowed', {
      status: 405,
      headers: corsHeadersWithAllow(),
    });
  }

  let packet;
  if (request.method === 'GET') {
    const encoded = new URL(request.url).searchParams.get('dns');
    if (!encoded || encoded.length > Math.ceil(MAX_DNS_MESSAGE_SIZE * 4 / 3) + 4) {
      return new Response('Invalid dns query parameter', { status: 400, headers: corsHeaders() });
    }
    packet = decodeBase64Url(encoded);
  } else {
    const contentType = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (contentType !== 'application/dns-message') {
      return new Response('Content-Type must be application/dns-message', { status: 415, headers: corsHeaders() });
    }
    const contentLength = Number(request.headers.get('content-length') || 0);
    if (contentLength > MAX_DNS_MESSAGE_SIZE) {
      return new Response('DNS message is too large', { status: 413, headers: corsHeaders() });
    }
    packet = new Uint8Array(await request.arrayBuffer());
  }

  if (!packet || packet.byteLength < 12) {
    return new Response('Invalid DNS query message', { status: 400, headers: corsHeaders() });
  }
  if (packet.byteLength > MAX_DNS_MESSAGE_SIZE) {
    return new Response('DNS message is too large', { status: 413, headers: corsHeaders() });
  }
  if (!isValidDnsQuery(packet)) {
    return new Response('Invalid DNS query message', { status: 400, headers: corsHeaders() });
  }

  const upstreams = getUpstreams(env);
  const fetcher = typeof env.FETCH === 'function' ? env.FETCH : fetch;
  try {
    const { body, upstream } = await fetchFastestDnsAnswer(fetcher, upstreams, packet);
    return new Response(body, {
      status: 200,
      headers: corsHeadersWithDns({
        'content-type': 'application/dns-message',
        'cache-control': 'no-store',
        'x-lederg-dns-node': env.NODE_ID || 'main-edge',
        'x-lederg-dns-upstream': new URL(upstream).hostname,
      }),
    });
  } catch {
    // All configured resolvers failed or returned invalid DNS data.
  }

  return jsonResponse({
    error: 'DNS service temporarily unavailable',
    node: env.NODE_ID || 'main-edge',
  }, 502);
}

function corsHeadersWithAllow() {
  return { ...corsHeaders(), allow: 'GET, POST, OPTIONS' };
}

function corsHeadersWithDns(extra) {
  return securityHeaders({
    ...corsHeaders(),
    ...extra,
  });
}

const SITE_URL = 'https://raw.githubusercontent.com/lederg001/LEDERG-NET/main/services/lederg-dns/index.html?v=lederg-dns-adaptive-tester-20261220';

async function handleWebsite(request, env = {}, ctx = {}) {
  const url = new URL(request.url);
  if (url.pathname === '/' || url.pathname === '/index.html') {
    const cacheKey = new Request('https://ledergdns.cc.cd/__site_cache/index-lederg-network-adaptive-v5.html');
    const edgeCache = typeof caches !== 'undefined' ? caches.default : null;
    if (edgeCache) {
      const cached = await edgeCache.match(cacheKey);
      if (cached) return cached;
    }

    const siteFetcher = typeof env.SITE_FETCH === 'function' ? env.SITE_FETCH : fetch;
    try {
      const source = await siteFetcher(SITE_URL, {
        headers: { accept: 'text/html' },
        cf: { cacheTtl: 120, cacheEverything: true },
      });
      if (!source.ok) throw new Error('site source unavailable');

      const page = new Response(await source.text(), {
        headers: securityHeaders({
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'public, max-age=60',
          'content-security-policy': "default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self' https:; base-uri 'self'; frame-ancestors 'none'",
          'x-frame-options': 'DENY',
          'permissions-policy': 'camera=(), microphone=(), geolocation=()',
        }),
      });
      if (edgeCache && ctx && typeof ctx.waitUntil === 'function') {
        ctx.waitUntil(edgeCache.put(cacheKey, page.clone()));
      }
      return page;
    } catch {
      return new Response('<!doctype html><title>LEDERG DNS</title><h1>LEDERG DNS</h1><p>Website assets are temporarily unavailable. The DNS service may still be online.</p>', {
        status: 503,
        headers: securityHeaders({
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
        }),
      });
    }
  }

  if (url.pathname === '/health' || url.pathname === '/api/edge') {
    const cf = request.cf || env.TEST_CF || {};
    return jsonResponse({
      service: 'LEDERG DNS',
      status: 'online',
      protocol: 'DNS-over-HTTPS (RFC 8484)',
      filtering: 'disabled',
      node: 'main-edge',
      edge: {
        colo: typeof cf.colo === 'string' ? cf.colo : 'unknown',
        city: typeof cf.city === 'string' ? cf.city : null,
        country: typeof cf.country === 'string' ? cf.country : null,
        region: typeof cf.region === 'string' ? cf.region : null,
      },
      upstreams: DEFAULT_UPSTREAMS.map((value) => new URL(value).hostname),
      strategy: 'fastest-valid-response with staggered failover',
      checkedAt: new Date().toISOString(),
    });
  }

  if (url.pathname === '/robots.txt') {
    return new Response('User-agent: *\\nAllow: /\\n', {
      headers: securityHeaders({ 'content-type': 'text/plain; charset=utf-8' }),
    });
  }
  return new Response('Not found', { status: 404, headers: securityHeaders() });
}

export default {
  async fetch(request, env = {}, ctx = {}) {
    const url = new URL(request.url);
    if (url.pathname === '/dns-query') return handleDnsQuery(request, env);
    return handleWebsite(request, env, ctx);
  },
};
