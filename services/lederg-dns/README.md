# LEDERG DNS

LEDERG DNS is a DNS-over-HTTPS service. The main endpoint implements RFC 8484 and serves the complete landing page directly from the Cloudflare Worker. The HTML, logo and diagnostics code are embedded in the Worker deployment; GitHub is used as source control only, with no GitHub fetch at runtime.

## Public endpoints

- Website: https://ledergdns.cc.cd/
- Main DoH: https://doh.ledergdns.cc.cd/dns-query
- Main health: https://ledergdns.cc.cd/health

## DoH behavior

- Supports RFC 8484 GET (`dns` base64url parameter) and POST (`application/dns-message`).
- Domain-category filtering is disabled.
- Queries use three public DoH upstreams: Cloudflare DNS, Google Public DNS, and Quad9's no-threat-blocking endpoint.
- Upstream selection uses per-isolate exponentially weighted latency (EWMA). The first request uses configured resolver order; after a valid answer, the fastest healthy upstream is preferred for subsequent requests in that Worker isolate.
- Requests use a hedged race: the first resolver starts immediately, and the next starts after an adaptive 70–180 ms delay (120 ms baseline). A failed resolver is tried again after the other candidates; repeated failures trigger an exponential cooldown up to 30 seconds. No resolver is permanently removed.
- The first valid DNS response wins and outstanding attempts are aborted. Each upstream attempt has a 2.5-second timeout. The response includes `x-lederg-dns-upstream` to identify the resolver that answered.
- A bounded, per-isolate positive-answer cache can answer repeat queries without contacting an upstream. It stores only validated NOERROR responses with answers and nonzero TTLs, uses the lowest resource-record TTL, decrements TTLs on cache hits, and rewrites the transaction ID for each client request.
- The cache is limited to 128 entries, 2 MiB total and 30 seconds maximum lifetime. Truncated, negative, oversized, ECS-bearing and zero-TTL responses are not cached. Cache memory is local to an active Worker isolate; it is not shared across edge locations or nodes and is cleared when an isolate is recycled.
- DNS answers still carry `Cache-Control: no-store`, so intermediary HTTP caches do not retain queries or responses. The in-memory resolver cache is separate from HTTP caching.
- Responses are checked for DNS transaction ID, response flag, opcode, question count, and matching question contents before being returned.
- DNS messages up to 65535 bytes and up to four questions per request remain accepted; only messages up to 4096 bytes are eligible for the local positive-answer cache. Upstream resolver privacy policies also apply.
- This is a DoH gateway to public upstream resolvers, not yet an independent recursive resolver.

## Transport security

The main zone is configured with:
- Minimum TLS version: TLS 1.2.
- TLS 1.3: enabled.
- TLS 1.3 0-RTT: disabled (the TLS 1.3 mode is `on`, not `zrt`).
- HTTP/2 and HTTP/3: enabled.
- HTTP-to-HTTPS redirection: enabled.
- HSTS, `X-Content-Type-Options`, and `Referrer-Policy` response headers on Worker responses.

TLS 1.3 cipher suites are selected by the edge TLS implementation; they are not set individually in Worker JavaScript. TLS 1.2 remains available for compatibility with older clients.

## Network deployment

- Main zone: `ledergdns.cc.cd`
- Main Worker: `lederg-dns`
- Website host: `ledergdns.cc.cd`
- DoH host: `doh.ledergdns.cc.cd`

Additional account Workers are independent public DoH endpoints. They are separate endpoints, not extra authoritative NS records and not a single combined Worker quota.

## Regional availability

A subset of Russian internet providers has been reported to throttle or interrupt traffic to certain large edge networks, including after a small per-connection transfer. Those restrictions apply outside the application. Cloudflare reports a roughly 16 KB per-connection transfer ceiling on affected ISPs; it is not a Worker configuration issue. Changing DNS code, TLS ciphers, or the HTTP version cannot guarantee connectivity through an affected provider. Sending random padding or unrelated files does not disguise the TLS endpoint and only consumes the connection budget.

The currently deployed edge nodes share the same underlying edge infrastructure family. They provide account-level redundancy, but they are not provider-diverse regional failover. Reliable availability in Russia requires at least one independently hosted DoH endpoint on a separately reachable network, plus real tests from multiple Russian ISPs before advertising it as available.

## Local tests

Requires Node.js 20+:

```bash
node --test tests/worker.test.mjs
```

## Client-side connection diagnostics

The landing page can send a small, real RFC 8484 DNS query to each of the nine public endpoints, measure round-trip time from the visitor's current network, and copy the fastest responding endpoint. This is a per-client measurement, not a promise that an ISP path remains reachable indefinitely. All nine endpoints still use Cloudflare edge infrastructure.

## Deployed edge endpoints

| Node | DoH endpoint | Health |
|---|---|---|
| Main | https://doh.ledergdns.cc.cd/dns-query | https://ledergdns.cc.cd/health |
| DNS1 | https://lederg-dns-node.lederg001.workers.dev/dns-query | https://lederg-dns-node.lederg001.workers.dev/health |
| DNS2 | https://lederg-dns-node.ledergdns2.workers.dev/dns-query | https://lederg-dns-node.ledergdns2.workers.dev/health |
| DNS3 | https://lederg-dns-node.ledergdns3.workers.dev/dns-query | https://lederg-dns-node.ledergdns3.workers.dev/health |
| DNS4 | https://lederg-dns-node.ledergdns4.workers.dev/dns-query | https://lederg-dns-node.ledergdns4.workers.dev/health |
| DNS5 | https://lederg-dns-node.ledergdns5.workers.dev/dns-query | https://lederg-dns-node.ledergdns5.workers.dev/health |
| DNS6 | https://lederg-dns-node.ledergneiro6.workers.dev/dns-query | https://lederg-dns-node.ledergneiro6.workers.dev/health |
| DNS7 | https://lederg-dns-node.ledergdns7.workers.dev/dns-query | https://lederg-dns-node.ledergdns7.workers.dev/health |
| DNS8 | https://lederg-dns-node.ledergdns8.workers.dev/dns-query | https://lederg-dns-node.ledergdns8.workers.dev/health |

The edge nodes are separate public endpoints in different Cloudflare accounts. They do not automatically share traffic or quotas with the main Worker, and they still use Cloudflare's edge network. Each node uses the same three-upstream race for resolver-side failover. A client can select among the endpoints, but account separation does not create independent physical networks.

## Transparency

The animated globe represents regional routing points in the LEDERG DNS logical network. LEDERG DNS controls its resolver software, endpoint directory and routing behavior. Physical edge infrastructure is supplied by infrastructure partners; LEDERG DNS does not claim ownership of those facilities.
