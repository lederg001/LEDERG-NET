# LEDERG NET

Единый портал экосистемы LEDERG. Статический сайт для GitHub Pages, без внешних JS-библиотек и сторонних шрифтов.

## Публикация

1. В репозитории `lederg001/LEDERG-NET` откройте **Settings → Pages**.
2. В разделе **Build and deployment** выберите **Deploy from a branch**, branch `main`, folder `/(root)`.
3. Нажмите Save.
4. В **Custom domain** укажите `lederg-net.cc.cd` и сохраните.
5. В DNS-провайдере домена создайте DNS-only записи GitHub Pages (см. ниже).
6. После проверки DNS включите **Enforce HTTPS** в настройках Pages.

Файл `CNAME` уже содержит `lederg-net.cc.cd`.

## DNS для корневого домена

Для зоны `lederg-net.cc.cd`:

| Type | Name | Content | Proxy |
|---|---|---|---|
| A | `@` | `185.199.108.153` | DNS only |
| A | `@` | `185.199.109.153` | DNS only |
| A | `@` | `185.199.110.153` | DNS only |
| A | `@` | `185.199.111.153` | DNS only |
| AAAA | `@` | `2606:50c0:8000::153` | DNS only |
| AAAA | `@` | `2606:50c0:8001::153` | DNS only |
| AAAA | `@` | `2606:50c0:8002::153` | DNS only |
| AAAA | `@` | `2606:50c0:8003::153` | DNS only |

Optional `www` alias: `CNAME www -> lederg001.github.io`, DNS only. Add `www.lederg-net.cc.cd` as a second custom domain only if you intend to use it.

Do not modify the DNS records for `ledmail.cc.cd`; that domain powers the existing mail service.

## Local smoke test

```bash
node --test tests/smoke.mjs
```

## Current features

- responsive black/red LEDERG portal
- quick links to MAIL, BOX, MESSENGER, GAME and SEARCH
- DuckDuckGo HTML results panel with external fallback link
- RU / UK / EN language toggle
- Moscow time and online/offline indicator
- PWA manifest and offline shell cache
- HOST placeholder clearly reports that hosting management is not connected yet
- AI Control Room at `/services/ai-command-center/`: one durable team chat, task auto-dispatch to specialist agents, shared agent handoffs, task queue and free-provider catalog
- Built-in Workers AI is the default no-user-key inference path when the Worker AI binding is configured; optional provider keys are encrypted server-side
- FREE AI LAB shows the recent provider/model inventory, access type, free-tier class, card requirement, modality and published limits; it supports filters, masked personal-key status and owner-controlled API-key connections
- The AI model scheduler distributes independent agent calls in a bounded 1:1 round-robin between Workers AI and the live-verified free pool. It rotates multiple model IDs, probes Kilo/OVH anonymous endpoints and tests eligible zero-cost models against owner-connected keys; failed or rate-limited public routes fall back to Workers AI


- AI Factory GitHub integration supports a repository-scoped GitHub App with automatic one-hour installation-token refresh; only Contents and Pull Request write access is requested. Setup guide: [services/ai-command-center/GITHUB-APP-SETUP.md](services/ai-command-center/GITHUB-APP-SETUP.md).

## Windows HTTP proxy for LEDERG NET

Run `LEDERG-NET-ACCELERATION.bat` as Administrator. The launcher contains its PowerShell module internally and does not download the accelerator from the internet.

The setup writes a local PAC file, starts a tiny loopback-only PAC file server at `127.0.0.1:39182`, and assigns that HTTP PAC URL through the current Windows user's `AutoConfigURL` setting. The PAC server runs in the background and is registered for the current user's next logins; it listens only on loopback. The PAC sends only `lederg-net.cc.cd` and its subdomains through HTTP proxy `176.111.37.5:39811`; every other hostname returns `DIRECT`. It does not configure adapter DNS, NRPT, DNS-over-HTTPS, a VPN, or a global static proxy.

The previous `AutoConfigURL` and startup entry are saved and restored by menu option **2 (OFF)**. The owned PAC file is deleted and the background PAC server is stopped during rollback. If a previous LEDERG DNS acceleration state exists, its saved DNS and browser settings are restored before proxy-only mode is applied.

Restart Chrome or Yandex Browser after enabling. This PAC setting is intended for browsers that use the Windows system proxy settings. WinHTTP-based background services may not use this per-domain browser PAC configuration.

**Scope note:** the login API is hosted separately at `lederg-core.lederg.workers.dev`. Per your request, that host is deliberately excluded from this PAC and connects directly. Only the LEDERG NET site hostname and its subdomains use the proxy.

## LEDERG MUSIC

- Every signed-in LEDERG account can upload supported audio files (up to 15 MiB per track); deletion remains administrator-only.
- MP3 uploads are parsed in the browser for ID3 title, artist, album and embedded JPEG/PNG/WebP artwork. Audio and artwork are stored in the private GitHub Contents repository through LEDERG CORE.
- The player includes seeking, volume, previous/next, shuffle, repeat and a searchable library. On smaller screens the player and library become a single-column layout.

## LEDERG PANZER

- Requires a signed-in LEDERG account and applies per-IP rate limits.
- IP lookup returns approximate network geolocation, ISP and ASN for public IP addresses only. It does not reveal a device's GPS location. It also shows previously observed ports, hostnames and CVE references from Shodan InternetDB; this is passive, potentially stale index data, not a live port scan. CVE matches can be unverified.
- Russian +7 lookup reports the operator and region of the original numbering range only. It does not identify a subscriber or their location; number portability can make the current carrier differ. The unauthenticated Kodtelefona demo is limited to 20 lookups per day per source IP.
- Domain lookup returns public DNS records (A, AAAA, MX, NS, TXT and CAA) and available RDAP registration events/nameservers. It performs passive lookups only; no arbitrary port scanning or probing of third-party hosts is included.

## PANZER defensive security toolkit

- PANZER blocks its own portal domain, the LEDERG CORE and primary NEIRO edge hostnames from PANZER domain lookups. The GitHub Pages IPv4/IPv6 endpoints used by LEDERG NET are excluded from PANZER IP lookup. This is a self-exclusion guard inside PANZER, not a claim that the public site is invisible to scanners outside PANZER.
- The +7 validator accepts Russian geographic and non-geographic numbering prefixes from 3–9; the open-numbering provider decides whether a specific range has an entry. It reports range metadata only, not a subscriber identity. Number portability may change the actual carrier.
- The local toolkit includes a cryptographically random password generator, Base64/URL encoder-decoder, SHA-256/SHA-512 checksums (including local-file SHA-256), JSON formatter/minifier, JWT header/payload decoder and IPv4 CIDR calculator. Those operations execute in the browser; content is not sent to LEDERG CORE. JWT decoding does not verify a token signature.
- Official external tool references include OWASP ZAP, Burp Suite Community, Nmap, testssl.sh, Semgrep, Trivy, CyberChef and OWASP WSTG. Active testing must be confined to authorized assets and agreed scope.
- Selecting PANZER switches the workspace to a black security theme and changes the shared AI widget to a separate LEDERG PANZER NEIRO conversation. LEDERG NEIRO keeps its independent history. PANZER NEIRO is routed to a separate Workers AI model, `@cf/zai-org/glm-5.2`, on the primary `dns` edge node.


## LEDERGTUBE

Public video and audio platform at `/services/ledergtube/`. Media is stored as public GitHub Release assets in repositories created and rotated from owner-connected GitHub tokens. See [the service guide](services/ledergtube/README.md).
