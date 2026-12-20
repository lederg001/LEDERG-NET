const DEFAULT_UPSTREAMS = [
  'https://cloudflare-dns.com/dns-query',
  'https://dns.google/dns-query',
  'https://dns10.quad9.net/dns-query',
];
const MAX_DNS_MESSAGE_SIZE = 65535;
const MAX_QUESTIONS = 4;
const UPSTREAM_TIMEOUT_MS = 2500;
const UPSTREAM_HEDGE_DELAY_MS = 120;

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

function encodeBase64Url(packet) {
  let binary = '';
  for (const value of packet) binary += String.fromCharCode(value);
  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

const DNS_CACHE_MAX_ENTRIES = 128;
const DNS_CACHE_MAX_BYTES = 2 * 1024 * 1024;
const DNS_CACHE_MAX_TTL_SECONDS = 30;
const dnsAnswerCache = new Map();
let dnsAnswerCacheBytes = 0;
const upstreamPerformance = new Map();

function parseDnsCacheLayout(packet) {
  if (!(packet instanceof Uint8Array) || packet.byteLength < 12 || packet.byteLength > 4096) return null;
  const questionCount = (packet[4] << 8) | packet[5];
  if (questionCount < 1 || questionCount > MAX_QUESTIONS) return null;

  const sectionCounts = [
    (packet[6] << 8) | packet[7],
    (packet[8] << 8) | packet[9],
    (packet[10] << 8) | packet[11],
  ];
  let offset = 12;
  for (let i = 0; i < questionCount; i += 1) {
    const name = readDnsName(packet, offset);
    if (!name || name.nextOffset + 4 > packet.byteLength) return null;
    offset = name.nextOffset + 4;
  }

  const ttlOffsets = [];
  let minTtl = Infinity;
  let hasEcs = false;
  let extendedRcode = 0;

  for (const count of sectionCounts) {
    for (let i = 0; i < count; i += 1) {
      const name = readDnsName(packet, offset);
      if (!name) return null;
      const fixed = name.nextOffset;
      if (fixed + 10 > packet.byteLength) return null;

      const type = (packet[fixed] << 8) | packet[fixed + 1];
      const ttlOffset = fixed + 4;
      const ttl = (
        packet[ttlOffset] * 0x1000000 +
        (packet[ttlOffset + 1] << 16) +
        (packet[ttlOffset + 2] << 8) +
        packet[ttlOffset + 3]
      ) >>> 0;
      const dataLength = (packet[fixed + 8] << 8) | packet[fixed + 9];
      const dataStart = fixed + 10;
      const dataEnd = dataStart + dataLength;
      if (dataEnd > packet.byteLength) return null;

      if (type === 41) {
        extendedRcode = packet[ttlOffset];
        let optionOffset = dataStart;
        while (optionOffset < dataEnd) {
          if (optionOffset + 4 > dataEnd) return null;
          const optionCode = (packet[optionOffset] << 8) | packet[optionOffset + 1];
          const optionLength = (packet[optionOffset + 2] << 8) | packet[optionOffset + 3];
          optionOffset += 4;
          if (optionOffset + optionLength > dataEnd) return null;
          if (optionCode === 8) hasEcs = true;
          optionOffset += optionLength;
        }
      } else {
        ttlOffsets.push({ offset: ttlOffset, ttl });
        if (ttl < minTtl) minTtl = ttl;
      }
      offset = dataEnd;
    }
  }

  if (offset !== packet.byteLength) return null;
  return { ttlOffsets, minTtl, hasEcs, extendedRcode };
}

function dnsCacheKey(query) {
  const normalized = query.slice();
  normalized[0] = 0;
  normalized[1] = 0;
  return encodeBase64Url(normalized);
}

function removeDnsCacheEntry(key) {
  const existing = dnsAnswerCache.get(key);
  if (!existing) return;
  dnsAnswerCache.delete(key);
  dnsAnswerCacheBytes = Math.max(0, dnsAnswerCacheBytes - existing.body.byteLength);
}

function getCachedDnsAnswer(query) {
  const key = dnsCacheKey(query);
  const entry = dnsAnswerCache.get(key);
  if (!entry) return null;

  const now = Date.now();
  if (now >= entry.expiresAt) {
    removeDnsCacheEntry(key);
    return null;
  }

  dnsAnswerCache.delete(key);
  dnsAnswerCache.set(key, entry);
  const answer = entry.body.slice();
  answer[0] = query[0];
  answer[1] = query[1];

  const elapsedSeconds = Math.floor(Math.max(0, now - entry.storedAt) / 1000);
  for (const item of entry.ttlOffsets) {
    const remaining = Math.max(0, item.ttl - elapsedSeconds);
    answer[item.offset] = (remaining >>> 24) & 0xff;
    answer[item.offset + 1] = (remaining >>> 16) & 0xff;
    answer[item.offset + 2] = (remaining >>> 8) & 0xff;
    answer[item.offset + 3] = remaining & 0xff;
  }
  return answer;
}

function cacheDnsAnswer(query, response) {
  if (!(response instanceof Uint8Array) || response.byteLength > 4096) return false;
  const flags = (response[2] << 8) | response[3];
  const answerCount = (response[6] << 8) | response[7];
  if ((flags & 0x8000) === 0 || (flags & 0x0200) !== 0 || (flags & 0x000f) !== 0 || answerCount === 0) {
    return false;
  }

  const queryLayout = parseDnsCacheLayout(query);
  const responseLayout = parseDnsCacheLayout(response);
  if (!queryLayout || !responseLayout || queryLayout.hasEcs || responseLayout.hasEcs || responseLayout.extendedRcode !== 0) {
    return false;
  }
  if (queryLayout.ttlOffsets.length !== 0 || !Number.isFinite(responseLayout.minTtl) || responseLayout.minTtl <= 0 ||
      responseLayout.ttlOffsets.length === 0) {
    return false;
  }

  const ttlSeconds = Math.min(responseLayout.minTtl, DNS_CACHE_MAX_TTL_SECONDS);
  const now = Date.now();
  const body = response.slice();
  body[0] = 0;
  body[1] = 0;
  const key = dnsCacheKey(query);
  removeDnsCacheEntry(key);

  while (dnsAnswerCache.size >= DNS_CACHE_MAX_ENTRIES ||
         dnsAnswerCacheBytes + body.byteLength > DNS_CACHE_MAX_BYTES) {
    const oldestKey = dnsAnswerCache.keys().next().value;
    if (oldestKey === undefined) break;
    removeDnsCacheEntry(oldestKey);
  }

  if (body.byteLength > DNS_CACHE_MAX_BYTES) return false;
  dnsAnswerCache.set(key, {
    body,
    storedAt: now,
    expiresAt: now + ttlSeconds * 1000,
    ttlOffsets: responseLayout.ttlOffsets,
  });
  dnsAnswerCacheBytes += body.byteLength;
  return true;
}

function upstreamState(upstream) {
  let state = upstreamPerformance.get(upstream);
  if (!state) {
    state = { ewmaMs: null, failures: 0, cooldownUntil: 0, successes: 0 };
    upstreamPerformance.set(upstream, state);
  }
  return state;
}

function rankUpstreams(upstreams) {
  const now = Date.now();
  return upstreams
    .map((upstream, index) => ({ upstream, index, state: upstreamState(upstream) }))
    .sort((a, b) => {
      const aCooling = a.state.cooldownUntil > now;
      const bCooling = b.state.cooldownUntil > now;
      if (aCooling !== bCooling) return aCooling ? 1 : -1;
      const aMeasured = Number.isFinite(a.state.ewmaMs);
      const bMeasured = Number.isFinite(b.state.ewmaMs);
      if (aMeasured !== bMeasured) return aMeasured ? -1 : 1;
      if (aMeasured && bMeasured) {
        const aScore = a.state.ewmaMs + a.state.failures * 500;
        const bScore = b.state.ewmaMs + b.state.failures * 500;
        if (aScore !== bScore) return aScore - bScore;
      }
      return a.index - b.index;
    })
    .map((item) => item.upstream);
}

function noteUpstreamSuccess(upstream, elapsedMs) {
  const state = upstreamState(upstream);
  const sample = Math.max(1, elapsedMs);
  state.ewmaMs = state.ewmaMs === null ? sample : (state.ewmaMs * 0.7) + (sample * 0.3);
  state.failures = 0;
  state.cooldownUntil = 0;
  state.successes += 1;
}

function noteUpstreamFailure(upstream) {
  const state = upstreamState(upstream);
  state.failures = Math.min(8, state.failures + 1);
  if (state.failures >= 2) {
    const backoffMs = Math.min(30000, 1000 * (2 ** (state.failures - 2)));
    state.cooldownUntil = Date.now() + backoffMs;
  }
}

function adaptiveHedgeDelay(upstreams) {
  const now = Date.now();
  const known = upstreams
    .map((upstream) => upstreamState(upstream))
    .filter((state) => Number.isFinite(state.ewmaMs) && state.cooldownUntil <= now)
    .map((state) => state.ewmaMs);
  if (known.length === 0) return UPSTREAM_HEDGE_DELAY_MS;
  return Math.max(70, Math.min(180, Math.round(Math.min(...known) * 1.5)));
}


async function validateDnsAnswer(response, packet) {
  if (!response.ok) throw new Error('upstream HTTP error');
  const contentType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (contentType !== 'application/dns-message') throw new Error('upstream returned an unexpected content type');
  const body = new Uint8Array(await response.arrayBuffer());
  if (!isValidDnsResponse(packet, body)) throw new Error('upstream returned an invalid DNS response');
  return body;
}

async function fetchDnsAnswer(fetcher, upstream, packet, signal) {
  try {
    const response = await fetcher(upstream, {
      method: 'POST',
      headers: {
        accept: 'application/dns-message',
        'content-type': 'application/dns-message',
      },
      body: packet,
      redirect: 'manual',
      signal,
    });
    return await validateDnsAnswer(response, packet);
  } catch (postError) {
    if (signal.aborted) throw postError;
    const url = new URL(upstream);
    url.searchParams.set('dns', encodeBase64Url(packet));
    const response = await fetcher(url.toString(), {
      method: 'GET',
      headers: { accept: 'application/dns-message' },
      redirect: 'manual',
      signal,
    });
    return validateDnsAnswer(response, packet);
  }
}

async function fetchFastestDnsAnswer(fetcher, upstreams, packet) {
  const orderedUpstreams = rankUpstreams(upstreams);
  const hedgeDelayMs = adaptiveHedgeDelay(orderedUpstreams);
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
      if (!settled && active === 0 && nextIndex >= orderedUpstreams.length) {
        settled = true;
        clearAttempts(null);
        reject(lastError);
      }
    };

    const launch = () => {
      if (settled || nextIndex >= orderedUpstreams.length) return;
      if (hedgeTimer !== null) {
        clearTimeout(hedgeTimer);
        hedgeTimer = null;
      }

      const upstream = orderedUpstreams[nextIndex++];
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort('upstream timeout'), UPSTREAM_TIMEOUT_MS);
      const startedAt = Date.now();
      attempts.push({ controller, timeout });
      active += 1;

      fetchDnsAnswer(fetcher, upstream, packet, controller.signal)
        .then((body) => {
          if (settled) return;
          noteUpstreamSuccess(upstream, Date.now() - startedAt);
          settled = true;
          clearAttempts(controller);
          resolve({ body, upstream });
        })
        .catch((error) => {
          clearTimeout(timeout);
          active -= 1;
          lastError = error;
          if (settled) return;
          noteUpstreamFailure(upstream);
          if (nextIndex < orderedUpstreams.length) launch();
          else maybeReject();
        });

      if (nextIndex < orderedUpstreams.length) {
        hedgeTimer = setTimeout(() => {
          hedgeTimer = null;
          launch();
        }, hedgeDelayMs);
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

  const cachedAnswer = getCachedDnsAnswer(packet);
  if (cachedAnswer) {
    return new Response(cachedAnswer, {
      status: 200,
      headers: corsHeadersWithDns({
        'content-type': 'application/dns-message',
        'cache-control': 'no-store',
        'x-lederg-dns-node': env.NODE_ID || 'main-edge',
        'x-lederg-dns-upstream': 'isolate-cache',
        'x-lederg-dns-cache': 'HIT',
      }),
    });
  }

  const upstreams = getUpstreams(env);
  const fetcher = typeof env.FETCH === 'function' ? env.FETCH : fetch;
  try {
    const { body, upstream } = await fetchFastestDnsAnswer(fetcher, upstreams, packet);
    cacheDnsAnswer(packet, body);
    return new Response(body, {
      status: 200,
      headers: corsHeadersWithDns({
        'content-type': 'application/dns-message',
        'cache-control': 'no-store',
        'x-lederg-dns-node': env.NODE_ID || 'main-edge',
        'x-lederg-dns-upstream': new URL(upstream).hostname,
        'x-lederg-dns-cache': 'MISS',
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

const SITE_HTML = "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"theme-color\" content=\"#08090d\"><link rel=\"icon\" type=\"image/webp\" href=\"data:image/webp;base64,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\"><link rel=\"apple-touch-icon\" href=\"data:image/webp;base64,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\"><meta name=\"description\" content=\"LEDERG DNS — global unfiltered DNS over HTTPS.\"><title>LEDERG DNS — Global DNS Network</title><style>\n:root{color-scheme:dark;--bg:#08090d;--panel:#11151e;--line:#272d39;--muted:#9ba4b4;--red:#ff4055;--green:#51e2a4}*{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at 50% -15%,#35111c 0,transparent 45%),var(--bg);color:#f5f6fa;font:15px/1.6 Inter,system-ui,Segoe UI,Arial,sans-serif;letter-spacing:-.02em}a{color:inherit;text-decoration:none}.wrap{max-width:1180px;margin:auto;padding:0 25px}.top{height:72px;border-bottom:1px solid #252a34;background:#08090de8;position:sticky;top:0;z-index:5;backdrop-filter:blur(15px)}.nav{height:100%;display:flex;align-items:center;justify-content:space-between}.brand{display:flex;align-items:center;gap:12px;font-weight:850;letter-spacing:.1em}.logo{width:38px;height:38px;display:grid;place-items:center;overflow:hidden;border-radius:12px;background:#090b10;box-shadow:0 0 25px #ff405544;border:1px solid #ff405577}.logo img{width:100%;height:100%;display:block;object-fit:cover}.brand small{display:block;color:#9ca4b2;font-size:9px;letter-spacing:.22em}.links{display:flex;align-items:center;gap:22px;color:#aab1bf;font-size:12px}.pill{border:1px solid #24513e;background:#11251c;color:var(--green);padding:6px 11px;border-radius:30px;font-size:10px;letter-spacing:.1em}.hero{display:grid;grid-template-columns:.86fr 1.14fr;gap:30px;align-items:center;padding:56px 0 28px}.eyebrow{color:#ff7786;font-size:10px;font-weight:800;letter-spacing:.24em}.hero h1{font-size:clamp(44px,6vw,76px);line-height:.96;letter-spacing:-.075em;margin:18px 0}.hero h1 em{font-style:normal;color:var(--red)}.lead{max-width:490px;color:#abb2bf;line-height:1.8}.actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:24px}.btn{display:inline-flex;align-items:center;justify-content:center;padding:12px 16px;border:1px solid var(--line);border-radius:11px;background:#171b24;color:white;font-size:12px;font-weight:750;cursor:pointer}.primary{border:0;background:linear-gradient(135deg,#ff5265,#b81936);box-shadow:0 10px 28px #d52b442b}.globe{position:relative;min-height:410px;border:1px solid #303541;border-radius:24px;overflow:hidden;background:radial-gradient(circle at 50% 50%,#28131b,#10151e 62%,#0a0c12);box-shadow:0 25px 85px #0008}.globe canvas{width:100%;height:410px;display:block}.globeTop,.globeBottom{position:absolute;left:20px;right:20px;display:flex;justify-content:space-between;gap:10px;color:#aeb6c4;font-size:9px;letter-spacing:.15em;pointer-events:none}.globeTop{top:18px}.globeBottom{bottom:15px}.globeBottom b{color:#ff7381}.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:12px 0 45px}.stat,.card,.endpoint{border:1px solid var(--line);background:linear-gradient(145deg,#151923,#0f1219);border-radius:15px;padding:17px}.stat small,.endpoint small{display:block;color:#969ead;font-size:9px;letter-spacing:.16em}.stat strong{display:block;font-size:21px;margin:7px 0 0;letter-spacing:-.05em}.stat span{font-size:10px;color:#939cab}.section{margin:48px 0}.section h2{margin:8px 0 16px;font-size:27px;letter-spacing:-.05em}.endpoint{display:flex;justify-content:space-between;align-items:center;gap:15px;padding:21px}.endpoint code{display:block;margin-top:7px;color:#ff8793;font:13px ui-monospace,Consolas,monospace;overflow-wrap:anywhere}.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}.card{padding:19px;min-height:130px}.icon{color:#ff7482;font-size:22px}.card b{display:block;margin-top:9px;font-size:13px}.card p{margin:5px 0 0;color:#9ba4b4;font-size:11px;line-height:1.7}.locations{display:grid;grid-template-columns:repeat(4,1fr);gap:9px}.loc{border:1px solid var(--line);border-radius:11px;background:#11151c;padding:12px;font-size:11px}.loc span{display:block;color:#8993a3;font-size:9px;margin-top:3px}.dot{display:inline-block;width:6px;height:6px;border-radius:50%;background:#ff4d61;box-shadow:0 0 10px #ff334e;margin-right:8px}.note{font-size:10px;color:#818a99;line-height:1.7;margin-top:12px}.footer{border-top:1px solid var(--line);margin-top:55px;padding:24px 0;color:#87909e;font-size:10px}.foot{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}#toast{position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:#202631;border:1px solid #404957;border-radius:10px;padding:9px 14px;font-size:11px;opacity:0;transition:.2s}#toast.show{opacity:1}@media(max-width:850px){.hero{grid-template-columns:1fr;padding-top:38px}.globe,.globe canvas{min-height:340px;height:340px}.stats{grid-template-columns:repeat(2,1fr)}.cards{grid-template-columns:repeat(2,1fr)}}@media(max-width:520px){.wrap{padding:0 15px}.links a{display:none}.hero h1{font-size:49px}.globe,.globe canvas{min-height:290px;height:290px}.cards{grid-template-columns:1fr}.locations{grid-template-columns:repeat(2,1fr)}.endpoint{align-items:flex-start;flex-direction:column}.stat{padding:13px}}\n.node-tools{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:15px 0}.node-tools button{cursor:pointer}.node-tools button:disabled{opacity:.42;cursor:not-allowed}.node-summary{color:#aab1bf;font-size:10px}.node-status{display:block;color:#aab1bf;font-size:9px;margin-top:8px}.loc[data-state=\"online\"]{border-color:#24513e}.loc[data-state=\"offline\"]{opacity:.62}.loc[data-state=\"testing\"]{border-color:#a66b35}</style></head><body>\n<header class=\"top\"><div class=\"wrap nav\"><a class=\"brand\" href=\"/\"><span class=\"logo\"><img src=\"data:image/webp;base64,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\" alt=\"LEDERG DNS emblem\"></span><span>LEDERG DNS<small>GLOBAL RESOLVER NETWORK</small></span></a><nav class=\"links\"><a href=\"#network\">Network</a><a href=\"#connect\">Connect</a><a href=\"#features\">Features</a><span class=\"pill\" id=\"live\">● CHECKING EDGE</span></nav></div></header>\n<main class=\"wrap\"><section class=\"hero\"><div><div class=\"eyebrow\">PUBLIC DNS · ENCRYPTED TRANSPORT</div><h1>THE INTERNET.<br><em>RESOLVED.</em></h1><p class=\"lead\">A free, unrestricted DNS-over-HTTPS resolver for everyday devices and developers. No ad filters, no category blocks — just DNS resolution over an encrypted HTTPS connection.</p><div class=\"actions\"><a class=\"btn primary\" href=\"#connect\">Connect LEDERG DNS ↗</a><a class=\"btn\" href=\"#network\">Explore network</a></div><p class=\"note\">Delivered by the LEDERG DNS distributed edge network. The globe visualizes representative regional routing points across our logical service network.</p></div><div class=\"globe\" id=\"network\"><div class=\"globeTop\"><b>LEDERG DNS / GLOBAL EDGE</b><span>NETWORK VISUALIZATION</span></div><canvas id=\"planet\" aria-label=\"Animated globe showing LEDERG DNS edge presence\"></canvas><div class=\"globeBottom\"><span>● <b>LEDERG DNS NETWORK</b> · GLOBAL EDGE</span><span id=\"edge\">LOCATING YOUR EDGE</span></div></div></section>\n<section class=\"stats\"><div class=\"stat\"><small>PROTOCOL</small><strong>DoH · RFC 8484</strong><span>Encrypted DNS transport</span></div><div class=\"stat\"><small>FILTERING</small><strong>Disabled</strong><span>Unfiltered profile</span></div><div class=\"stat\"><small>EDGE STATUS</small><strong id=\"edgeStatus\">Checking…</strong><span id=\"edgeLocation\">Connecting to edge</span></div><div class=\"stat\"><small>UPSTREAM</small><strong>Multi-resolver</strong><span>Automatic fallback</span></div></section>\n<section class=\"section\" id=\"connect\"><div class=\"eyebrow\">ONE ENDPOINT</div><h2>Connect to LEDERG DNS</h2><div class=\"endpoint\"><div><small>DNS-OVER-HTTPS ENDPOINT</small><code>https://doh.ledergdns.cc.cd/dns-query</code></div><button class=\"btn primary\" id=\"copy\">Copy endpoint</button></div><p class=\"note\">Compatible with DoH clients supporting application/dns-message. The Worker does not intentionally store DNS request contents. The upstream resolvers have their own privacy policies.</p></section>\n<section class=\"section\" id=\"features\"><div class=\"eyebrow\">CORE CAPABILITIES</div><h2>Simple by design. Global by delivery.</h2><div class=\"cards\"><article class=\"card\"><div class=\"icon\">⌁</div><b>Encrypted DNS</b><p>Standard DNS wire messages sent to LEDERG DNS over HTTPS.</p></article><article class=\"card\"><div class=\"icon\">◎</div><b>Unfiltered resolution</b><p>No built-in blocking of ads, trackers, sites or content categories.</p></article><article class=\"card\"><div class=\"icon\">↗</div><b>Resolver failover</b><p>Try the next configured public resolver if one upstream is unavailable.</p></article><article class=\"card\"><div class=\"icon\">◉</div><b>Global edge delivery</b><p>Requests are routed through the nearest available LEDERG DNS edge point.</p></article><article class=\"card\"><div class=\"icon\">⌘</div><b>Open standard</b><p>GET and POST support for application/dns-message.</p></article><article class=\"card\"><div class=\"icon\">⌖</div><b>Edge diagnostics</b><p>See the edge location that handled your health-check request.</p></article></div></section>\n\n<section class=\"section\" id=\"nodes\"><div class=\"eyebrow\">INDEPENDENT RESOLVER NODES</div><h2>LEDERG DNS network endpoints</h2><div class=\"locations\">\n<a class=\"loc\" href=\"https://doh.ledergdns.cc.cd/dns-query\"><b><i class=\"dot\"></i>MAIN · DNS</b><span>doh.ledergdns.cc.cd</span></a>\n<a class=\"loc\" href=\"https://lederg-dns-node.lederg001.workers.dev/dns-query\"><b><i class=\"dot\"></i>NODE 1 · DNS1</b><span>lederg001.workers.dev</span></a>\n<a class=\"loc\" href=\"https://lederg-dns-node.ledergdns2.workers.dev/dns-query\"><b><i class=\"dot\"></i>NODE 2 · DNS2</b><span>ledergdns2.workers.dev</span></a>\n<a class=\"loc\" href=\"https://lederg-dns-node.ledergdns3.workers.dev/dns-query\"><b><i class=\"dot\"></i>NODE 3 · DNS3</b><span>ledergdns3.workers.dev</span></a>\n<a class=\"loc\" href=\"https://lederg-dns-node.ledergdns4.workers.dev/dns-query\"><b><i class=\"dot\"></i>NODE 4 · DNS4</b><span>ledergdns4.workers.dev</span></a>\n<a class=\"loc\" href=\"https://lederg-dns-node.ledergdns5.workers.dev/dns-query\"><b><i class=\"dot\"></i>NODE 5 · DNS5</b><span>ledergdns5.workers.dev</span></a>\n<a class=\"loc\" href=\"https://lederg-dns-node.ledergneiro6.workers.dev/dns-query\"><b><i class=\"dot\"></i>NODE 6 · DNS6</b><span>ledergneiro6.workers.dev</span></a>\n<a class=\"loc\" href=\"https://lederg-dns-node.ledergdns7.workers.dev/dns-query\"><b><i class=\"dot\"></i>NODE 7 · DNS7</b><span>ledergdns7.workers.dev</span></a>\n<a class=\"loc\" href=\"https://lederg-dns-node.ledergdns8.workers.dev/dns-query\"><b><i class=\"dot\"></i>NODE 8 · DNS8</b><span>ledergdns8.workers.dev</span></a>\n</div><div class=\"node-tools\"><button class=\"btn primary\" id=\"testNodes\" type=\"button\">TEST CONNECTIONS</button><button class=\"btn\" id=\"copyFastest\" type=\"button\" disabled>COPY FASTEST</button><span class=\"node-summary\" id=\"nodeSummary\">Not tested on this connection</span></div><p class=\"note\">Each node is an independent DoH endpoint in the LEDERG DNS network. Clients can choose a node directly; the primary endpoint does not yet automatically distribute requests across all nodes.</p></section>\n\n<section class=\"section\"><div class=\"eyebrow\">EDGE LOCATIONS</div><h2>LEDERG DNS edge presence</h2><div class=\"locations\" id=\"locations\"></div><p class=\"note\">Representative regional routing points for the LEDERG DNS logical network. Actual routing varies dynamically; these points describe service reach, not LEDERG-owned physical data centers.</p></section></main>\n<footer class=\"footer\"><div class=\"wrap foot\"><span>© 2026 LEDERG DNS · GLOBAL DNS SERVICE</span><span>LEDERG DNS GLOBAL NETWORK · UNFILTERED PROFILE</span><a href=\"/health\">Service health ↗</a></div></footer><div id=\"toast\">Endpoint copied</div>\n<script>\n(()=>{const cvs=document.getElementById('planet'),g=cvs.getContext('2d');const cities=[['Seattle',47.6,-122.3],['San Francisco',37.8,-122.4],['Los Angeles',34.1,-118.2],['Chicago',41.9,-87.6],['New York',40.7,-74],['Miami',25.8,-80.2],['Toronto',43.7,-79.4],['Mexico City',19.4,-99.1],['São Paulo',-23.5,-46.6],['London',51.5,-.1],['Paris',48.9,2.4],['Frankfurt',50.1,8.7],['Stockholm',59.3,18.1],['Madrid',40.4,-3.7],['Johannesburg',-26.2,28],['Dubai',25.2,55.3],['Mumbai',19.1,72.9],['Singapore',1.35,103.8],['Tokyo',35.7,139.7],['Seoul',37.6,127],['Sydney',-33.9,151.2],['Melbourne',-37.8,145]];let rot=-.45,w=0,h=0;function resize(){const d=Math.min(devicePixelRatio||1,2),r=cvs.getBoundingClientRect();w=r.width;h=r.height;cvs.width=w*d;cvs.height=h*d;g.setTransform(d,0,0,d,0,0)}function pt(lat,lon){const a=lat*Math.PI/180,b=lon*Math.PI/180+rot;return{x:w/2+Math.cos(a)*Math.sin(b)*w*.36,y:h/2-Math.sin(a)*h*.36,z:Math.cos(a)*Math.cos(b)}}function frame(){g.clearRect(0,0,w,h);const x=w/2,y=h/2,r=Math.min(w,h)*.36;const halo=g.createRadialGradient(x,y,r*.2,x,y,r*1.35);halo.addColorStop(0,'#ff33451e');halo.addColorStop(1,'#ff334500');g.fillStyle=halo;g.fillRect(0,0,w,h);g.beginPath();g.arc(x,y,r,0,7);g.fillStyle='#0c1520';g.fill();g.strokeStyle='#ff536866';g.stroke();g.save();g.beginPath();g.arc(x,y,r,0,7);g.clip();for(let lat=-60;lat<=60;lat+=30){g.beginPath();for(let lon=-180;lon<=180;lon+=4){const p=pt(lat,lon);lon===-180?g.moveTo(p.x,p.y):g.lineTo(p.x,p.y)}g.strokeStyle='#9fb4ca22';g.stroke()}for(let lon=-150;lon<180;lon+=30){g.beginPath();for(let lat=-90;lat<=90;lat+=3){const p=pt(lat,lon);lat===-90?g.moveTo(p.x,p.y):g.lineTo(p.x,p.y)}g.strokeStyle='#9fb4ca1c';g.stroke()}const seen=cities.map(c=>({name:c[0],p:pt(c[1],c[2])})).filter(c=>c.p.z>0);seen.forEach((c,i)=>{const n=seen[(i+4)%seen.length];g.beginPath();g.moveTo(c.p.x,c.p.y);g.quadraticCurveTo(x+(c.p.x-x)*.3,y-r*.55,n.p.x,n.p.y);g.strokeStyle='#ff46551e';g.stroke()});seen.forEach(c=>{g.beginPath();g.arc(c.p.x,c.p.y,2.3,0,7);g.fillStyle='#ff5267';g.shadowColor='#ff334e';g.shadowBlur=12;g.fill();g.shadowBlur=0});g.restore();rot+=.0015;requestAnimationFrame(frame)}document.getElementById('locations').innerHTML=cities.slice(0,16).map(c=>'<div class=\"loc\"><b><i class=\"dot\"></i>'+c[0]+'</b><span>LEDERG DNS · EDGE NODE</span></div>').join('');document.getElementById('copy').onclick=async()=>{try{await navigator.clipboard.writeText('https://doh.ledergdns.cc.cd/dns-query');const t=document.getElementById('toast');t.classList.add('show');setTimeout(()=>t.classList.remove('show'),1500)}catch(e){}};async function health(){try{const d=await(await fetch('/health',{cache:'no-store'})).json();const place=[d.edge.city,d.edge.country,d.edge.colo].filter(Boolean).join(' · ')||d.edge.colo;document.getElementById('live').textContent='● EDGE ONLINE';document.getElementById('edgeStatus').textContent='Online';document.getElementById('edgeLocation').textContent=place;document.getElementById('edge').textContent='YOUR EDGE · '+d.edge.colo}catch(e){document.getElementById('live').textContent='● STATUS UNKNOWN';document.getElementById('edgeStatus').textContent='Unknown'}}new ResizeObserver(resize).observe(cvs);resize();requestAnimationFrame(frame);health();setInterval(health,30000)})();\n</script><script>\n(()=>{\n  const links=[...document.querySelectorAll('#nodes .locations a.loc')];\n  const testButton=document.getElementById('testNodes');\n  const copyButton=document.getElementById('copyFastest');\n  const summary=document.getElementById('nodeSummary');\n  if(!links.length||!testButton||!copyButton||!summary)return;\n  let fastest=null;\n  const queryPacket=Uint8Array.from([0x12,0x34,0x01,0x00,0x00,0x01,0x00,0x00,0x00,0x00,0x00,0x00,0x03,0x77,0x77,0x77,0x07,0x65,0x78,0x61,0x6d,0x70,0x6c,0x65,0x03,0x63,0x6f,0x6d,0x00,0x00,0x01,0x00,0x01]);\n  const dnsParam=btoa(String.fromCharCode(...queryPacket)).replaceAll('=','').replaceAll('+','-').replaceAll('/','_');\n  const statusFor=(link)=>{\n    let status=link.querySelector('.node-status');\n    if(!status){status=document.createElement('small');status.className='node-status';link.appendChild(status)}\n    return status;\n  };\n  async function probe(link){\n    const controller=new AbortController();\n    const timeout=setTimeout(()=>controller.abort(),3500);\n    const started=performance.now();\n    try{\n      const url=new URL(link.href);\n      url.searchParams.set('dns',dnsParam);\n      const response=await fetch(url.toString(),{\n        method:'GET',\n        headers:{accept:'application/dns-message'},\n        cache:'no-store',\n        signal:controller.signal\n      });\n      if(!response.ok)throw new Error('HTTP '+response.status);\n      const type=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();\n      if(type!=='application/dns-message')throw new Error('Unexpected DNS response');\n      const answer=new Uint8Array(await response.arrayBuffer());\n      if(answer.length<12||answer[0]!==0x12||answer[1]!==0x34||(answer[2]&0x80)===0)throw new Error('Invalid DNS answer');\n      return {link,ms:Math.round(performance.now()-started),ok:true};\n    }catch(error){\n      return {link,ok:false,error:error&&error.name==='AbortError'?'TIMEOUT':'UNREACHABLE'};\n    }finally{clearTimeout(timeout)}\n  }\n  testButton.addEventListener('click',async()=>{\n    testButton.disabled=true;\n    copyButton.disabled=true;\n    fastest=null;\n    testButton.textContent='TESTING...';\n    summary.textContent='Sending real DNS probes...';\n    links.forEach(link=>{\n      link.dataset.state='testing';\n      statusFor(link).textContent='TESTING';\n    });\n    const results=await Promise.all(links.map(probe));\n    const online=results.filter(item=>item.ok).sort((a,b)=>a.ms-b.ms);\n    results.forEach(item=>{\n      item.link.dataset.state=item.ok?'online':'offline';\n      statusFor(item.link).textContent=item.ok?item.ms+' ms · ONLINE':item.error;\n    });\n    fastest=online[0]||null;\n    summary.textContent=online.length+' / '+links.length+' reachable'+(fastest?' · Fastest: '+fastest.ms+' ms':' · No working endpoint');\n    copyButton.disabled=!fastest;\n    testButton.disabled=false;\n    testButton.textContent='RETEST CONNECTIONS';\n  });\n  copyButton.addEventListener('click',async()=>{\n    if(!fastest)return;\n    try{\n      await navigator.clipboard.writeText(fastest.link.href);\n      copyButton.textContent='COPIED';\n      setTimeout(()=>copyButton.textContent='COPY FASTEST',1500);\n    }catch{\n      summary.textContent='Clipboard unavailable — copy the highlighted endpoint manually';\n    }\n  });\n})();\n</script></body></html>";

async function handleWebsite(request, env = {}) {
  const url = new URL(request.url);
  if (url.pathname === '/' || url.pathname === '/index.html') {
    return new Response(SITE_HTML, {
      status: 200,
      headers: securityHeaders({
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'public, max-age=60',
        'content-security-policy': "default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self' https:; base-uri 'self'; frame-ancestors 'none'",
        'x-frame-options': 'DENY',
        'permissions-policy': 'camera=(), microphone=(), geolocation=()',
      }),
    });
  }

  if (url.pathname === '/health' || url.pathname === '/api/edge') {
    const cf = request.cf || env.TEST_CF || {};
    const health = {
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
      upstreams: getUpstreams(env).map((value) => new URL(value).hostname),
      strategy: 'adaptive EWMA upstream selection + hedged failover + TTL-safe isolate cache',
      checkedAt: new Date().toISOString(),
    };

    if (url.searchParams.get('probe') === '1') {
      const probePacket = Uint8Array.from([
        0x4c, 0x44, 0x01, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
        0x07, 0x65, 0x78, 0x61, 0x6d, 0x70, 0x6c, 0x65, 0x03, 0x63, 0x6f, 0x6d, 0x00,
        0x00, 0x01, 0x00, 0x01,
      ]);
      const fetcher = typeof env.FETCH === 'function' ? env.FETCH : fetch;
      health.probe = await Promise.all(getUpstreams(env).map(async (upstream) => {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort('diagnostic timeout'), 5000);
        try {
          const body = await fetchDnsAnswer(fetcher, upstream, probePacket, controller.signal);
          return { upstream: new URL(upstream).hostname, ok: true, responseBytes: body.byteLength };
        } catch (error) {
          return {
            upstream: new URL(upstream).hostname,
            ok: false,
            error: String(error?.message || error).slice(0, 180),
          };
        } finally {
          clearTimeout(timeout);
        }
      }));
    }

    return jsonResponse(health);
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
