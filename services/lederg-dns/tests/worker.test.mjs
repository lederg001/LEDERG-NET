import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.mjs';
import nodeWorker from '../node-worker.template.mjs';
import { Script } from 'node:vm';
import { readFileSync } from 'node:fs';

const dnsPacket = Uint8Array.from([0x12,0x34,0x01,0x00,0x00,0x01,0x00,0x00,0x00,0x00,0x00,0x00,0x03,0x77,0x77,0x77,0x07,0x65,0x78,0x61,0x6d,0x70,0x6c,0x65,0x03,0x63,0x6f,0x6d,0x00,0x00,0x01,0x00,0x01]);

function base64url(bytes) {
  return Buffer.from(bytes).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}
function dnsAnswer(packet, ttl = 60) {
  const answer = new Uint8Array(packet.length + 16);
  answer.set(packet);
  answer[2] = packet[2] | 0x80;
  answer[3] = 0x80;
  answer[6] = 0;
  answer[7] = 1;
  answer.set([
    0xc0, 0x0c, 0x00, 0x01, 0x00, 0x01,
    (ttl >>> 24) & 0xff, (ttl >>> 16) & 0xff, (ttl >>> 8) & 0xff, ttl & 0xff,
    0x00, 0x04, 0x01, 0x02, 0x03, 0x04,
  ], packet.length);
  return answer;
}
let envRunId = 0;
function env(fetchImpl, upstreams) {
  const id = ++envRunId;
  const selected = upstreams || [
    `https://test-${id}-one.example/dns-query`,
    `https://test-${id}-two.example/dns-query`,
  ];
  return { UPSTREAMS: selected, FETCH: fetchImpl };
}
function ctx() { return { waitUntil() {} }; }

test('a faster secondary upstream wins and cancels the slower request', async () => {
  const valid = Uint8Array.from([...dnsPacket.slice(0, 2), 0x81, 0x80, ...dnsPacket.slice(4)]);
  const calls = [];
  let primarySignal;
  const response = await worker.fetch(new Request('https://doh.ledergdns.cc.cd/dns-query', {
    method: 'POST', headers: { 'content-type': 'application/dns-message' }, body: dnsPacket,
  }), env(async (url, init) => {
    calls.push(url);
    if (url.includes('upstream-one')) {
      primarySignal = init.signal;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => resolve(new Response(valid, { headers: { 'content-type': 'application/dns-message' } })), 500);
        init.signal.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new Error('slower request cancelled'));
        }, { once: true });
      });
    }
    return new Response(valid, { headers: { 'content-type': 'application/dns-message' } });
  }, ['https://upstream-one.example/dns-query', 'https://upstream-two.example/dns-query']), ctx());

  assert.deepEqual(calls, [
    'https://upstream-one.example/dns-query',
    'https://upstream-two.example/dns-query',
  ]);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-lederg-dns-upstream'), 'upstream-two.example');
  assert.equal(primarySignal.aborted, true);
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), valid);
});


test('accepts a DNS upstream response that canonicalizes QNAME letter case', async () => {
  const mixedCaseQuery = Uint8Array.from(dnsPacket);
  mixedCaseQuery[13] = 0x57;
  mixedCaseQuery[14] = 0x57;
  mixedCaseQuery[15] = 0x57;
  mixedCaseQuery[17] = 0x45;
  const canonicalResponse = Uint8Array.from([...dnsPacket.slice(0, 2), 0x81, 0x80, ...dnsPacket.slice(4)]);
  const response = await worker.fetch(new Request('https://doh.ledergdns.cc.cd/dns-query', {
    method: 'POST', headers: { 'content-type': 'application/dns-message' }, body: mixedCaseQuery,
  }), env(async () => new Response(canonicalResponse, {
    headers: { 'content-type': 'application/dns-message' },
  })), ctx());

  assert.equal(response.status, 200);
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), canonicalResponse);
});

test('GET DoH decodes RFC 8484 dns parameter and returns DNS wire format', async () => {
  let received;
  const responsePacket = Uint8Array.from([...dnsPacket.slice(0, 2), 0x81, 0x80, ...dnsPacket.slice(4)]);
  const response = await worker.fetch(new Request('https://doh.ledergdns.cc.cd/dns-query?dns=' + base64url(dnsPacket)), env(async (url, init) => {
    received = { url, body: new Uint8Array(init.body) };
    return new Response(responsePacket, { headers: { 'content-type': 'application/dns-message' } });
  }, ['https://get-one.example/dns-query']), ctx());
  assert.equal(received.url, 'https://get-one.example/dns-query');
  assert.deepEqual(received.body, dnsPacket);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/dns-message');
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), responsePacket);
});

test('POST DoH retries the same upstream with GET after a network failure', async () => {
  const calls = [];
  const responsePacket = Uint8Array.from([...dnsPacket.slice(0, 2), 0x81, 0x80, ...dnsPacket.slice(4)]);
  const response = await worker.fetch(new Request('https://doh.ledergdns.cc.cd/dns-query', {
    method: 'POST', headers: { 'content-type': 'application/dns-message' }, body: dnsPacket,
  }), env(async (url, init) => {
    calls.push({ url, method: init.method, redirect: init.redirect });
    if (calls.length === 1) throw new Error('upstream unavailable');
    return new Response(responsePacket, { headers: { 'content-type': 'application/dns-message' } });
  }, ['https://post-one.example/dns-query']), ctx());
  assert.equal(calls[0].url, 'https://post-one.example/dns-query');
  assert.match(calls[1].url, /^https:\/\/post-one\.example\/dns-query\?dns=/);
  assert.deepEqual(calls.map(({ method, redirect }) => ({ method, redirect })), [
    { method: 'POST', redirect: 'manual' },
    { method: 'GET', redirect: 'manual' },
  ]);
  assert.equal(response.status, 200);
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), responsePacket);
});

test('rejects malformed or oversized DNS messages', async () => {
  const bad = await worker.fetch(new Request('https://doh.ledergdns.cc.cd/dns-query?dns=AA'), env(async () => { throw new Error('must not fetch'); }), ctx());
  assert.equal(bad.status, 400);
  const large = new Uint8Array(65536);
  const tooLarge = await worker.fetch(new Request('https://doh.ledergdns.cc.cd/dns-query', {
    method: 'POST', headers: { 'content-type': 'application/dns-message' }, body: large,
  }), env(async () => { throw new Error('must not fetch'); }), ctx());
  assert.equal(tooLarge.status, 413);
});

test('serves the complete LEDERG DNS landing page from the Worker with no GitHub runtime fetch', async () => {
  let externalFetches = 0;
  const response = await worker.fetch(new Request('https://ledergdns.cc.cd/'), {
    SITE_FETCH: async () => {
      externalFetches += 1;
      throw new Error('the Cloudflare-hosted site must not fetch GitHub at runtime');
    },
  }, ctx());
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/html/);
  const html = await response.text();
  assert.match(html, /LEDERG DNS emblem/);
  assert.match(html, /id="testNodes"/);
  assert.match(html, /id="copyFastest"/);
  assert.equal(externalFetches, 0);
});

test('health endpoint reports the serving edge without exposing client IP', async () => {
  const response = await worker.fetch(new Request('https://ledergdns.cc.cd/health'), {
    ...env(async () => { throw new Error('not a DoH request'); }),
    TEST_CF: { colo: 'ARN', city: 'Stockholm', country: 'SE' },
  }, ctx());
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.service, 'LEDERG DNS');
  assert.equal(data.status, 'online');
  assert.equal(data.edge.colo, 'ARN');
  assert.equal('clientIp' in data, false);
});

test('rejects a DNS response packet sent as a query', async () => {
  const responsePacket = Uint8Array.from([...dnsPacket.slice(0, 2), 0x81, 0x80, ...dnsPacket.slice(4)]);
  const badQuery = await worker.fetch(new Request('https://doh.ledergdns.cc.cd/dns-query', {
    method: 'POST', headers: { 'content-type': 'application/dns-message' }, body: responsePacket,
  }), env(async () => { throw new Error('must not fetch'); }), ctx());
  assert.equal(badQuery.status, 400);
});

test('rejects an upstream answer with a mismatched transaction ID and tries fallback', async () => {
  const valid = Uint8Array.from([...dnsPacket.slice(0, 2), 0x81, 0x80, ...dnsPacket.slice(4)]);
  const mismatched = Uint8Array.from([...valid]);
  mismatched[1] = mismatched[1] ^ 0xff;
  const calls = [];
  const response = await worker.fetch(new Request('https://doh.ledergdns.cc/dns-query', {
    method: 'POST', headers: { 'content-type': 'application/dns-message' }, body: dnsPacket,
  }), env(async (url) => {
    calls.push(url);
    return new Response(calls.length === 1 ? mismatched : valid, { headers: { 'content-type': 'application/dns-message' } });
  }), ctx());
  assert.equal(calls.length, 2);
  assert.equal(response.status, 200);
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), valid);
});

test('rejects an upstream packet that is not marked as a DNS response', async () => {
  const notAResponse = Uint8Array.from(dnsPacket);
  const response = await worker.fetch(new Request('https://doh.ledergdns.cc/dns-query', {
    method: 'POST', headers: { 'content-type': 'application/dns-message' }, body: dnsPacket,
  }), env(async () => new Response(notAResponse, { headers: { 'content-type': 'application/dns-message' } })), ctx());
  assert.equal(response.status, 502);
});

test('sends an upstream timeout signal and keeps DoH responses uncacheable', async () => {
  let signal;
  const responsePacket = Uint8Array.from([...dnsPacket.slice(0, 2), 0x81, 0x80, ...dnsPacket.slice(4)]);
  const response = await worker.fetch(new Request('https://doh.ledergdns.cc/dns-query', {
    method: 'POST', headers: { 'content-type': 'application/dns-message' }, body: dnsPacket,
  }), env(async (_url, init) => {
    signal = init.signal;
    return new Response(responsePacket, { headers: { 'content-type': 'application/dns-message' } });
  }), ctx());
  assert.equal(response.status, 200);
  assert.ok(signal instanceof AbortSignal);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('strict-transport-security'), 'max-age=31536000; includeSubDomains');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
});



test('landing page provides a real DoH connection test and parses all inline scripts', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /id="testNodes"/);
  assert.match(html, /id="copyFastest"/);
  assert.ok(html.includes('application/dns-message'));
  assert.match(html, /node-status/);
  assert.equal(html.split('<a class="loc"').length - 1, 9);
  const scripts = html.split('<script>').slice(1).map((part) => part.split('</script>')[0]);
  assert.ok(scripts.length > 0);
  for (const script of scripts) new Script(script, { filename: 'services/lederg-dns/index.html' });
});

test('node template health response supports browser diagnostics and lists three upstreams', async () => {
  const response = await nodeWorker.fetch(new Request('https://node.example/health'), {}, ctx());
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), '*');
  assert.equal(data.node, 'DNS_NODE');
  assert.equal(data.upstreams.length, 3);
});

test('node template uses a faster secondary upstream and cancels the slower request', async () => {
  const valid = Uint8Array.from([...dnsPacket.slice(0, 2), 0x81, 0x80, ...dnsPacket.slice(4)]);
  const originalFetch = globalThis.fetch;
  const calls = [];
  let primarySignal;
  globalThis.fetch = async (url, init) => {
    calls.push(url);
    if (url.includes('cloudflare-dns.com')) {
      primarySignal = init.signal;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => resolve(new Response(valid, { headers: { 'content-type': 'application/dns-message' } })), 500);
        init.signal.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new Error('slower request cancelled'));
        }, { once: true });
      });
    }
    return new Response(valid, { headers: { 'content-type': 'application/dns-message' } });
  };
  try {
    const response = await nodeWorker.fetch(new Request('https://node.example/dns-query', {
      method: 'POST', headers: { 'content-type': 'application/dns-message' }, body: dnsPacket,
    }), {}, ctx());
    assert.equal(response.status, 200);
    assert.deepEqual(calls, [
      'https://cloudflare-dns.com/dns-query',
      'https://dns.google/dns-query',
    ]);
    assert.equal(response.headers.get('x-lederg-dns-upstream'), 'dns.google');
    assert.equal(primarySignal.aborted, true);
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), valid);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test('falls back to RFC 8484 GET when an upstream rejects POST', async () => {
  const calls = [];
  const valid = Uint8Array.from([...dnsPacket.slice(0, 2), 0x81, 0x80, ...dnsPacket.slice(4)]);
  const response = await worker.fetch(new Request('https://doh.ledergdns.cc.cd/dns-query', {
    method: 'POST', headers: { 'content-type': 'application/dns-message' }, body: dnsPacket,
  }), env(async (url, init) => {
    calls.push({ url, method: init.method, redirect: init.redirect });
    if (init.method === 'POST') return new Response('POST not supported', { status: 405 });
    assert.match(url, /[?&]dns=/);
    return new Response(valid, { headers: { 'content-type': 'application/dns-message' } });
  }), ctx());

  assert.equal(response.status, 200);
  assert.deepEqual(calls.map((item) => item.method), ['POST', 'GET']);
  assert.deepEqual(calls.map((item) => item.redirect), ['manual', 'manual']);
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), valid);
});

test('node template accepts a canonicalized case-insensitive DNS question', async () => {
  const mixedCaseQuery = Uint8Array.from(dnsPacket);
  mixedCaseQuery[13] = 0x57;
  mixedCaseQuery[14] = 0x57;
  mixedCaseQuery[15] = 0x57;
  mixedCaseQuery[17] = 0x45;
  const canonicalResponse = Uint8Array.from([...dnsPacket.slice(0, 2), 0x81, 0x80, ...dnsPacket.slice(4)]);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(canonicalResponse, {
    headers: { 'content-type': 'application/dns-message' },
  });
  try {
    const response = await nodeWorker.fetch(new Request('https://node.example/dns-query', {
      method: 'POST', headers: { 'content-type': 'application/dns-message' }, body: mixedCaseQuery,
    }), {}, ctx());
    assert.equal(response.status, 200);
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), canonicalResponse);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test('node template falls back to RFC 8484 GET when an upstream rejects POST', async () => {
  const calls = [];
  const valid = Uint8Array.from([...dnsPacket.slice(0, 2), 0x81, 0x80, ...dnsPacket.slice(4)]);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, method: init.method, redirect: init.redirect });
    if (init.method === 'POST') return new Response('POST not supported', { status: 405 });
    assert.match(url, /[?&]dns=/);
    return new Response(valid, { headers: { 'content-type': 'application/dns-message' } });
  };
  try {
    const response = await nodeWorker.fetch(new Request('https://node.example/dns-query', {
      method: 'POST', headers: { 'content-type': 'application/dns-message' }, body: dnsPacket,
    }), {}, ctx());
    assert.equal(response.status, 200);
    assert.deepEqual(calls.map((item) => item.method), ['POST', 'GET']);
  assert.deepEqual(calls.map((item) => item.redirect), ['manual', 'manual']);
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), valid);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test('health probe reports the result of each configured resolver independently', async () => {
  const valid = Uint8Array.from([...dnsPacket.slice(0, 2), 0x81, 0x80, ...dnsPacket.slice(4)]);
  const attempted = [];
  const response = await worker.fetch(new Request('https://ledergdns.cc.cd/health?probe=1'), env(async (url, init) => {
    attempted.push({ url, method: init.method });
    const answer = new Uint8Array(init.body);
    answer[2] |= 0x80;
    answer[3] |= 0x80;
    return new Response(answer, { headers: { 'content-type': 'application/dns-message' } });
  }), ctx());
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.probe.length, 2);
  assert.ok(data.probe.every((item) => item.ok));
  assert.equal(attempted.length, 2);
});


test('health probe reports independent upstream results using valid DNS packets', async () => {
  const calls = [];
  const redirects = [];
  const response = await worker.fetch(new Request('https://ledergdns.cc.cd/health?probe=1'), env(async (url, init) => {
    calls.push(url);
    redirects.push(init.redirect);
    const packet = new Uint8Array(init.body);
    packet[2] |= 0x80;
    packet[3] |= 0x80;
    return new Response(packet, { headers: { 'content-type': 'application/dns-message' } });
  }), ctx());
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.probe.length, 2);
  assert.ok(data.probe.every((item) => item.ok && item.responseBytes >= 12));
  assert.equal(calls.length, 2);
  assert.deepEqual(redirects, ['manual', 'manual']);
});


test('uses the isolate DNS cache for positive answers and rewrites the transaction ID', async () => {
  const queryA = Uint8Array.from(dnsPacket);
  queryA[13] = 0x63; queryA[14] = 0x63; queryA[15] = 0x68;
  queryA[0] = 0xaa;
  queryA[1] = 0x55;
  const queryB = Uint8Array.from(queryA);
  queryB[0] = 0xbb;
  queryB[1] = 0x66;
  let upstreamCalls = 0;
  const fetchImpl = async (_url, init) => {
    upstreamCalls += 1;
    return new Response(dnsAnswer(new Uint8Array(init.body), 45), {
      headers: { 'content-type': 'application/dns-message' },
    });
  };

  const first = await worker.fetch(new Request('https://doh.ledergdns.cc.cd/dns-query', {
    method: 'POST', headers: { 'content-type': 'application/dns-message' }, body: queryA,
  }), env(fetchImpl, ['https://cache-upstream.example/dns-query']), ctx());
  const second = await worker.fetch(new Request('https://doh.ledergdns.cc.cd/dns-query', {
    method: 'POST', headers: { 'content-type': 'application/dns-message' }, body: queryB,
  }), env(fetchImpl, ['https://cache-upstream.example/dns-query']), ctx());

  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.equal(upstreamCalls, 1);
  assert.equal(first.headers.get('x-lederg-dns-cache'), 'MISS');
  assert.equal(second.headers.get('x-lederg-dns-cache'), 'HIT');
  const cachedBody = new Uint8Array(await second.arrayBuffer());
  assert.deepEqual([...cachedBody.slice(0, 2)], [0xbb, 0x66]);
  assert.equal(cachedBody[39], 0);
  assert.equal(cachedBody[40], 0);
  assert.equal(cachedBody[41], 0);
  assert.ok(cachedBody[42] <= 45);
});

test('promotes the fastest successful upstream for the next independent query', async () => {
  const slow = 'https://slow-upstream.test/dns-query';
  const fast = 'https://fast-upstream.test/dns-query';
  const calls = [];
  const queryA = Uint8Array.from(dnsPacket);
  const queryB = Uint8Array.from(dnsPacket);
  queryB[13] = 0x61;
  queryB[14] = 0x70;
  queryB[15] = 0x69;

  const fetchImpl = async (url, init) => {
    calls.push(url);
    const packet = new Uint8Array(init.body);
    if (url === slow) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => resolve(new Response(dnsAnswer(packet, 30), {
          headers: { 'content-type': 'application/dns-message' },
        })), 400);
        init.signal.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new Error('slow path aborted after a faster answer'));
        }, { once: true });
      });
    }
    return new Response(dnsAnswer(packet, 30), {
      headers: { 'content-type': 'application/dns-message' },
    });
  };

  const first = await worker.fetch(new Request('https://doh.ledergdns.cc.cd/dns-query', {
    method: 'POST', headers: { 'content-type': 'application/dns-message' }, body: queryA,
  }), env(fetchImpl, [slow, fast]), ctx());
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('x-lederg-dns-upstream'), 'fast-upstream.test');

  calls.length = 0;
  const second = await worker.fetch(new Request('https://doh.ledergdns.cc.cd/dns-query', {
    method: 'POST', headers: { 'content-type': 'application/dns-message' }, body: queryB,
  }), env(fetchImpl, [slow, fast]), ctx());
  assert.equal(second.status, 200);
  assert.equal(calls[0], fast);
  assert.equal(second.headers.get('x-lederg-dns-upstream'), 'fast-upstream.test');
});

test('node template uses a positive DNS answer cache and rewrites transaction IDs', async () => {
  const queryA = Uint8Array.from(dnsPacket);
  queryA[13] = 0x6e; queryA[14] = 0x64; queryA[15] = 0x63;
  queryA[0] = 0xcc;
  queryA[1] = 0x11;
  const queryB = Uint8Array.from(queryA);
  queryB[0] = 0xdd;
  queryB[1] = 0x22;
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = async (_url, init) => {
    upstreamCalls += 1;
    return new Response(dnsAnswer(new Uint8Array(init.body), 45), {
      headers: { 'content-type': 'application/dns-message' },
    });
  };
  try {
    const first = await nodeWorker.fetch(new Request('https://node.example/dns-query', {
      method: 'POST', headers: { 'content-type': 'application/dns-message' }, body: queryA,
    }), {}, ctx());
    const second = await nodeWorker.fetch(new Request('https://node.example/dns-query', {
      method: 'POST', headers: { 'content-type': 'application/dns-message' }, body: queryB,
    }), {}, ctx());
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.equal(upstreamCalls, 1);
    assert.equal(second.headers.get('x-lederg-dns-cache'), 'HIT');
    const cachedBody = new Uint8Array(await second.arrayBuffer());
    assert.deepEqual([...cachedBody.slice(0, 2)], [0xdd, 0x22]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
