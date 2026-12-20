# LEDERG DNS

LEDERG DNS is a DNS-over-HTTPS service. The main endpoint implements RFC 8484 and serves the project landing page.

## Public endpoints

- Website: https://ledergdns.cc.cd/
- Main DoH: https://doh.ledergdns.cc.cd/dns-query
- Main health: https://ledergdns.cc.cd/health

## DoH behavior

- Supports RFC 8484 GET (`dns` base64url parameter) and POST (`application/dns-message`).
- Domain-category filtering is disabled.
- Queries are sent to the primary public resolver first. The secondary resolver is used only if the primary times out, fails, or returns an invalid answer.
- Each upstream attempt has a 2.5-second timeout.
- Responses are checked for DNS transaction ID, response flag, opcode, question count, and matching question contents before being returned.
- DNS messages are not intentionally stored by the Worker; every response is marked `no-store`. Upstream resolver privacy policies also apply.
- The initial implementation accepts DNS messages up to 65535 bytes and allows up to four questions per request.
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

A subset of Russian internet providers has been reported to throttle or interrupt traffic to certain large edge networks, including after a small per-connection transfer. Those restrictions apply outside the application and can affect TCP/TLS and QUIC/HTTP/3 alike. Changing DNS code, TLS ciphers, or the HTTP version cannot guarantee connectivity through an affected provider.

The currently deployed edge nodes share the same underlying edge infrastructure family. They provide account-level redundancy, but they are not provider-diverse regional failover. Reliable availability in Russia requires at least one independently hosted DoH endpoint on a separately reachable network, plus real tests from multiple Russian ISPs before advertising it as available.

## Local tests

Requires Node.js 20+:

```bash
node --test tests/worker.test.mjs
```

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

The edge nodes are independent public endpoints and currently use the same two public DoH upstreams. They do not automatically share traffic or quotas with the main Worker. A client, health-check monitor, or future resolver directory can select among them.

## Transparency

The animated globe represents regional routing points in the LEDERG DNS logical network. LEDERG DNS controls its resolver software, endpoint directory and routing behavior. Physical edge infrastructure is supplied by infrastructure partners; LEDERG DNS does not claim ownership of those facilities.
