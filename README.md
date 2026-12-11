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


## Windows HTTP proxy for LEDERG NET

Run `LEDERG-NET-ACCELERATION.bat` as Administrator. The launcher contains its PowerShell module internally and does not download the accelerator from the internet.

The setup writes a local PAC file, starts a tiny loopback-only PAC file server at `127.0.0.1:39182`, and assigns that HTTP PAC URL through the current Windows user's `AutoConfigURL` setting. The PAC server runs in the background and is registered for the current user's next logins; it listens only on loopback. The PAC sends only `lederg-net.cc.cd` and its subdomains through HTTP proxy `176.111.37.5:39811`; every other hostname returns `DIRECT`. It does not configure adapter DNS, NRPT, DNS-over-HTTPS, a VPN, or a global static proxy.

The previous `AutoConfigURL` and startup entry are saved and restored by menu option **2 (OFF)**. The owned PAC file is deleted and the background PAC server is stopped during rollback. If a previous LEDERG DNS acceleration state exists, its saved DNS and browser settings are restored before proxy-only mode is applied.

Restart Chrome or Yandex Browser after enabling. This PAC setting is intended for browsers that use the Windows system proxy settings. WinHTTP-based background services may not use this per-domain browser PAC configuration.

**Scope note:** the login API is hosted separately at `lederg-core.lederg.workers.dev`. Per your request, that host is deliberately excluded from this PAC and connects directly. Only the LEDERG NET site hostname and its subdomains use the proxy.
