const DEFAULT_UPSTREAMS = [
  'https://cloudflare-dns.com/dns-query',
  'https://dns.google/dns-query',
  'https://dns10.quad9.net/dns-query',
];
const NODE_ID = 'DNS_NODE';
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

function readDnsName(packet, start) {
  let offset = start;
  let nextOffset = null;
  let jumps = 0;
  const labels = [];
  while (offset < packet.length) {
    const length = packet[offset];
    if (length === 0) return { labels, nextOffset: nextOffset === null ? offset + 1 : nextOffset };
    if ((length & 0xc0) === 0xc0) {
      if (offset + 1 >= packet.length) return null;
      const pointer = ((length & 0x3f) << 8) | packet[offset + 1];
      if (pointer >= packet.length || ++jumps > 16) return null;
      if (nextOffset === null) nextOffset = offset + 2;
      offset = pointer;
      continue;
    }
    if ((length & 0xc0) !== 0 || length > 63 || offset + 1 + length > packet.length) return null;
    labels.push(Array.from(packet.subarray(offset + 1, offset + 1 + length), (value) => value >= 0x41 && value <= 0x5a ? value + 0x20 : value));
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
  return (flags & 0x8000) === 0 && ((flags >> 11) & 0x0f) === 0 && dnsQuestions(packet) !== null;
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
  return Boolean(queryQuestions && responseQuestions &&
    queryQuestions.length === responseQuestions.length &&
    JSON.stringify(queryQuestions) === JSON.stringify(responseQuestions));
}

function decodeBase64Url(value) {
  if (!value || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4);
    const raw = atob(base64);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function corsHeaders(extra = {}) {
  return securityHeaders({
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'content-type, accept',
    'access-control-max-age': '86400',
    ...extra,
  });
}

function encodeBase64Url(packet) {
  let binary = '';
  for (const value of packet) binary += String.fromCharCode(value);
  return btoa(binary).replace(/=/g, '').replace(/\\+/g, '-').replace(/\\//g, '_');
}

async function validateDnsAnswer(response, packet) {
  if (!response.ok) throw new Error('upstream HTTP error');
  if ((response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase() !== 'application/dns-message') {
    throw new Error('unexpected upstream content type');
  }
  const body = new Uint8Array(await response.arrayBuffer());
  if (!isValidDnsResponse(packet, body)) throw new Error('invalid upstream DNS response');
  return body;
}

async function fetchDnsAnswer(upstream, packet, signal) {
  try {
    const response = await fetch(upstream, {
      method: 'POST',
      headers: { accept: 'application/dns-message', 'content-type': 'application/dns-message' },
      body: packet,
      redirect: 'error',
      signal,
    });
    return await validateDnsAnswer(response, packet);
  } catch (postError) {
    if (signal.aborted) throw postError;
    const url = new URL(upstream);
    url.searchParams.set('dns', encodeBase64Url(packet));
    const response = await fetch(url.toString(), {
      method: 'GET',
      headers: { accept: 'application/dns-message' },
      redirect: 'error',
      signal,
    });
    return validateDnsAnswer(response, packet);
  }
}

async function fetchFastestDnsAnswer(upstreams, packet) {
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

      fetchDnsAnswer(upstream, packet, controller.signal)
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


export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/health') {
      return new Response(JSON.stringify({
        service: 'LEDERG DNS',
        node: NODE_ID,
        status: 'online',
        protocol: 'DNS-over-HTTPS (RFC 8484)',
        filtering: 'disabled',
        edge: {
          colo: typeof request.cf?.colo === 'string' ? request.cf.colo : 'unknown',
          city: typeof request.cf?.city === 'string' ? request.cf.city : null,
          country: typeof request.cf?.country === 'string' ? request.cf.country : null,
        },
        upstreams: DEFAULT_UPSTREAMS.map((value) => new URL(value).hostname),
        strategy: 'fastest-valid-response with staggered failover',
      }), {
        headers: securityHeaders({
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'no-store',
          'access-control-allow-origin': '*',
        }),
      });
    }

    if (url.pathname !== '/dns-query') {
      return new Response('LEDERG DNS node ' + NODE_ID + ' · use /dns-query or /health', {
        headers: securityHeaders({ 'content-type': 'text/plain; charset=utf-8' }),
      });
    }

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders() });
    if (request.method !== 'GET' && request.method !== 'POST') {
      return new Response('Method not allowed', { status: 405, headers: corsHeaders({ allow: 'GET, POST, OPTIONS' }) });
    }

    let packet;
    if (request.method === 'GET') {
      const encoded = url.searchParams.get('dns');
      if (!encoded || encoded.length > Math.ceil(MAX_DNS_MESSAGE_SIZE * 4 / 3) + 4) {
        return new Response('Invalid dns query parameter', { status: 400, headers: corsHeaders() });
      }
      packet = decodeBase64Url(encoded);
    } else {
      if ((request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase() !== 'application/dns-message') {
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
    try {
      const { body, upstream } = await fetchFastestDnsAnswer(DEFAULT_UPSTREAMS, packet);
      return new Response(body, {
        status: 200,
        headers: corsHeaders({
          'content-type': 'application/dns-message',
          'cache-control': 'no-store',
          'x-lederg-dns-node': NODE_ID,
          'x-lederg-dns-upstream': new URL(upstream).hostname,
        }),
      });
    } catch {
      // All configured resolvers failed or returned invalid DNS data.
    }

    return new Response(JSON.stringify({
      error: 'DNS service temporarily unavailable',
      node: NODE_ID,
    }), {
      status: 502,
      headers: corsHeaders({
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
      }),
    });
  },
};
