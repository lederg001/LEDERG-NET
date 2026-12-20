const DEFAULT_UPSTREAMS = [
  'https://cloudflare-dns.com/dns-query',
  'https://dns.google/dns-query',
];
const MAX_DNS_MESSAGE_SIZE = 65535;

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'access-control-allow-origin': '*',
    },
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
  return {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'content-type, accept',
    'access-control-max-age': '86400',
  };
}

async function handleDnsQuery(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders() });
  if (request.method !== 'GET' && request.method !== 'POST') {
    return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, POST, OPTIONS' } });
  }
  let packet;
  if (request.method === 'GET') {
    packet = decodeBase64Url(new URL(request.url).searchParams.get('dns'));
    if (!packet) return new Response('Invalid dns query parameter', { status: 400 });
  } else {
    const contentType = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (contentType !== 'application/dns-message') {
      return new Response('Content-Type must be application/dns-message', { status: 415 });
    }
    packet = new Uint8Array(await request.arrayBuffer());
  }
  if (packet.byteLength < 12) return new Response('DNS message is shorter than the DNS header', { status: 400 });
  if (packet.byteLength > MAX_DNS_MESSAGE_SIZE) return new Response('DNS message is too large', { status: 413 });

  const upstreams = Array.isArray(env.UPSTREAMS) && env.UPSTREAMS.length ? env.UPSTREAMS : DEFAULT_UPSTREAMS;
  const fetcher = typeof env.FETCH === 'function' ? env.FETCH : fetch;
  let lastError;
  for (const upstream of upstreams) {
    try {
      const result = await fetcher(upstream, {
        method: 'POST',
        headers: { accept: 'application/dns-message', 'content-type': 'application/dns-message' },
        body: packet,
      });
      if (!result.ok) {
        lastError = new Error('Upstream returned HTTP ' + result.status);
        continue;
      }
      const body = await result.arrayBuffer();
      if (body.byteLength < 12 || body.byteLength > MAX_DNS_MESSAGE_SIZE) {
        lastError = new Error('Upstream returned an invalid DNS message size');
        continue;
      }
      return new Response(body, {
        status: 200,
        headers: {
          ...corsHeaders(),
          'content-type': 'application/dns-message',
          'cache-control': 'no-store',
          'x-lederg-dns-node': env.NODE_ID || 'main-edge',
        },
      });
    } catch (error) {
      lastError = error;
    }
  }
  return jsonResponse({
    error: 'All configured DNS upstreams are unavailable',
    node: env.NODE_ID || 'main-edge',
    detail: lastError ? String(lastError.message || lastError) : 'unknown upstream error',
  }, 502);
}

const SITE_URL = 'https://raw.githubusercontent.com/lederg001/LEDERG-NET/main/services/lederg-dns/index.html?v=lederg-dns-network-brand-20261220';

async function handleWebsite(request, env = {}, ctx = {}) {
  const url = new URL(request.url);
  if (url.pathname === '/' || url.pathname === '/index.html') {
    const cacheKey = new Request('https://ledergdns.cc.cd/__site_cache/index-lederg-network-v2.html');
    const edgeCache = typeof caches !== 'undefined' ? caches.default : null;
    if (edgeCache) {
      const cached = await edgeCache.match(cacheKey);
      if (cached) return cached;
    }
    const siteFetcher = typeof env.SITE_FETCH === 'function' ? env.SITE_FETCH : fetch;
    try {
      const source = await siteFetcher(SITE_URL, { headers: { accept: 'text/html' }, cf: { cacheTtl: 120, cacheEverything: true } });
      if (!source.ok) throw new Error('GitHub source returned HTTP ' + source.status);
      const page = new Response(await source.text(), {
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'public, max-age=60',
          'x-content-type-options': 'nosniff',
          'referrer-policy': 'strict-origin-when-cross-origin',
        },
      });
      if (edgeCache && ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(edgeCache.put(cacheKey, page.clone()));
      return page;
    } catch {
      return new Response('<!doctype html><title>LEDERG DNS</title><h1>LEDERG DNS</h1><p>Website assets are temporarily unavailable. The DNS service may still be online.</p>', {
        status: 503,
        headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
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
      upstreams: ['Primary Public Resolver', 'Secondary Public Resolver'],
      checkedAt: new Date().toISOString(),
    });
  }
  if (url.pathname === '/robots.txt') {
    return new Response('User-agent: *\nAllow: /\n', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }
  return new Response('Not found', { status: 404 });
}

export default {
  async fetch(request, env = {}, ctx = {}) {
    const url = new URL(request.url);
    if (url.pathname === '/dns-query') return handleDnsQuery(request, env);
    return handleWebsite(request, env, ctx);
  },
};
