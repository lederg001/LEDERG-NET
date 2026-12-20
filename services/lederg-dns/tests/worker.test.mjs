import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.mjs';

const dnsPacket = Uint8Array.from([0x12,0x34,0x01,0x00,0x00,0x01,0x00,0x00,0x00,0x00,0x00,0x00,0x03,0x77,0x77,0x77,0x07,0x65,0x78,0x61,0x6d,0x70,0x6c,0x65,0x03,0x63,0x6f,0x6d,0x00,0x00,0x01,0x00,0x01]);

function base64url(bytes) {
  return Buffer.from(bytes).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}
function env(fetchImpl) {
  return { UPSTREAMS: ['https://upstream-one.example/dns-query', 'https://upstream-two.example/dns-query'], FETCH: fetchImpl };
}
function ctx() { return { waitUntil() {} }; }

test('GET DoH decodes RFC 8484 dns parameter and returns DNS wire format', async () => {
  let received;
  const responsePacket = Uint8Array.from([...dnsPacket.slice(0, 2), 0x81, 0x80, ...dnsPacket.slice(4)]);
  const response = await worker.fetch(new Request('https://doh.ledergdns.cc.cd/dns-query?dns=' + base64url(dnsPacket)), env(async (url, init) => {
    received = { url, body: new Uint8Array(init.body) };
    return new Response(responsePacket, { headers: { 'content-type': 'application/dns-message' } });
  }), ctx());
  assert.equal(received.url, 'https://upstream-one.example/dns-query');
  assert.deepEqual(received.body, dnsPacket);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/dns-message');
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), responsePacket);
});

test('POST DoH retries the next upstream after a network failure', async () => {
  const calls = [];
  const responsePacket = Uint8Array.from([0x12,0x34,0x81,0x80,0x00,0x01,0x00,0x01,0x00,0x00,0x00,0x00]);
  const response = await worker.fetch(new Request('https://doh.ledergdns.cc.cd/dns-query', {
    method: 'POST', headers: { 'content-type': 'application/dns-message' }, body: dnsPacket,
  }), env(async (url) => {
    calls.push(url);
    if (calls.length === 1) throw new Error('upstream unavailable');
    return new Response(responsePacket, { headers: { 'content-type': 'application/dns-message' } });
  }), ctx());
  assert.deepEqual(calls, ['https://upstream-one.example/dns-query', 'https://upstream-two.example/dns-query']);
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

test('serves the LEDERG DNS landing page from the GitHub source', async () => {
  const response = await worker.fetch(new Request('https://ledergdns.cc.cd/'), {
    ...env(async () => { throw new Error('not a DoH request'); }),
    SITE_FETCH: async () => new Response('<html><title>LEDERG DNS</title><p>LEDERG DNS Network</p><a href="/dns-query">DoH</a></html>'),
  }, ctx());
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/html/);
  const html = await response.text();
  assert.match(html, /LEDERG DNS/);
  assert.match(html, /LEDERG DNS Network/);
  assert.match(html, /dns-query/);
});

test('health endpoint reports the serving edge without exposing client IP', async () => {
  const response = await worker.fetch(new Request('https://ledergdns.cc.cd/health'), {
    ...env(async () => { throw new Error('not a DoH request'); }),
    TEST_EDGE: { colo: 'ARN', city: 'Stockholm', country: 'SE' },
  }, ctx());
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.service, 'LEDERG DNS');
  assert.equal(data.status, 'online');
  assert.equal(data.edge.colo, 'ARN');
  assert.equal('clientIp' in data, false);
});
