# LEDERG DNS

LEDERG DNS is a global DNS-over-HTTPS service. Its main resolver serves the landing page and RFC 8484 endpoint.

## Endpoints

- Website: https://ledergdns.cc.cd/
- DoH: https://doh.ledergdns.cc.cd/dns-query
- Health: https://ledergdns.cc.cd/health

## Current resolver behavior

- Supports RFC 8484 GET (`dns` base64url parameter) and POST (`application/dns-message`).
- No domain-category filtering is enabled.
- Uses a primary public DNS resolver first and a secondary public DNS resolver as fallback.
- DNS messages are not intentionally stored by the Worker. Upstream resolver privacy policies also apply.
- The initial implementation accepts DNS messages up to 65535 bytes.

This is a DoH gateway to public upstream resolvers, not yet an independent recursive resolver.

## Network deployment

- Main account label: `dns`
- Zone: `ledergdns.cc.cd`
- Main Worker: `lederg-dns`
- Website custom domain: `ledergdns.cc.cd`
- DoH custom domain: `doh.ledergdns.cc.cd`

Additional account Workers can be deployed as independent DoH endpoints on their own `workers.dev` hostnames. They are separate endpoints, not extra authoritative NS records and not a single combined Worker quota.

## Local tests

Requires Node.js 20+:

```bash
node --test tests/worker.test.mjs
```

## Deploy with Wrangler

Install Wrangler, authenticate with the account used for the LEDERG DNS deployment, and run:

```bash
npx wrangler deploy
```

Custom domains are attached to the LEDERG DNS service deployment. The website HTML is stored in this GitHub directory and read by the main Worker from the public raw GitHub URL with edge caching.

## Transparency

The animated globe represents regional routing points in the LEDERG DNS logical network. The LEDERG DNS service controls its resolver software, endpoint directory and routing behavior. Physical edge infrastructure is supplied by infrastructure partners; LEDERG DNS does not claim ownership of those facilities. The health endpoint reports the serving network point when location metadata is available.

## Deployed edge endpoints

| Account | DoH endpoint | Health |
|---|---|---|
| dns (main) | https://doh.ledergdns.cc.cd/dns-query | https://ledergdns.cc.cd/health |
| dns1 | https://lederg-dns-node.lederg001.workers.dev/dns-query | https://lederg-dns-node.lederg001.workers.dev/health |
| dns2 | https://lederg-dns-node.ledergdns2.workers.dev/dns-query | https://lederg-dns-node.ledergdns2.workers.dev/health |
| dns3 | https://lederg-dns-node.ledergdns3.workers.dev/dns-query | https://lederg-dns-node.ledergdns3.workers.dev/health |
| dns4 | https://lederg-dns-node.ledergdns4.workers.dev/dns-query | https://lederg-dns-node.ledergdns4.workers.dev/health |
| dns5 | https://lederg-dns-node.ledergdns5.workers.dev/dns-query | https://lederg-dns-node.ledergdns5.workers.dev/health |
| dns6 | https://lederg-dns-node.ledergneiro6.workers.dev/dns-query | https://lederg-dns-node.ledergneiro6.workers.dev/health |
| dns7 | https://lederg-dns-node.ledergdns7.workers.dev/dns-query | https://lederg-dns-node.ledergdns7.workers.dev/health |
| dns8 | https://lederg-dns-node.ledergdns8.workers.dev/dns-query | https://lederg-dns-node.ledergdns8.workers.dev/health |

All eight secondary account workers are deployed and enabled. Each is an independent endpoint using a primary public DNS resolver with a secondary public DNS resolver as fallback.

The edge nodes are independent public endpoints and currently use the same two public DoH upstreams. They do not automatically share traffic or quotas with the main Worker. A client, health-check monitor, or future resolver directory can select among them.
