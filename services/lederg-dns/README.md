# LEDERG DNS

Global DNS-over-HTTPS service. The main Worker serves the landing page and the RFC 8484 endpoint.

## Endpoints

- Website: https://ledergdns.cc.cd/
- DoH: https://doh.ledergdns.cc.cd/dns-query
- Health: https://ledergdns.cc.cd/health

## Current resolver behavior

- Supports RFC 8484 GET (`dns` base64url parameter) and POST (`application/dns-message`).
- No domain-category filtering is enabled.
- Uses Cloudflare Public DNS first and Google Public DNS as fallback.
- DNS messages are not intentionally stored by the Worker. Upstream resolver privacy policies also apply.
- The initial implementation limits DNS message bodies to 4096 bytes.

This is a DoH gateway to public upstream resolvers, not yet an independent recursive resolver.

## Cloudflare resources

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

Install Wrangler, authenticate with the Cloudflare `dns` account, and run:

```bash
npx wrangler deploy
```

Custom domains are attached separately in Cloudflare Workers & Pages. The website HTML is stored in this GitHub directory and read by the main Worker from the public raw GitHub URL with edge caching.

## Transparency

The animated globe is a representative visualization of Cloudflare network metros. LEDERG DNS is delivered by Cloudflare's edge network; LEDERG does not own those physical data centers. The health endpoint reports the actual Cloudflare colo handling that request when Cloudflare supplies that metadata.
