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


## Windows DNS acceleration

Run `LEDERG-NET-ACCELERATION.bat` and approve the Windows administrator prompt. The launcher contains its PowerShell module internally and does not download the accelerator through a network proxy.

The setup creates NRPT DNS rules only for `lederg-net.cc.cd` and `lederg-core.lederg.workers.dev`. Google Public DNS (8.8.8.8) is first, Cloudflare (1.1.1.1) is the backup, and the DNS client is configured to use DNS-over-HTTPS without falling back to plain UDP for those resolver mappings. It does not replace adapter-wide DNS servers, create a PAC file, or configure an HTTP/WinHTTP proxy. The OFF action removes only the rules created by this tool, restores previous DoH settings, and cleans up the older LEDERG proxy/PAC setup using its saved snapshot.

This helps when the restriction is DNS-level. DNS-over-HTTPS cannot by itself overcome IP-address blocking or TLS/SNI filtering. After setup the script checks both the portal and LEDERG CORE HTTPS endpoint and reports when DNS succeeds but HTTPS remains unavailable.


### Browser DNS handoff

The accelerator also detects installed Google Chrome and Yandex Browser and, where no conflicting machine policy exists, temporarily configures their DNS mode to `off` so they use the Windows DNS client rather than their own DoH resolver. Chrome's built-in DNS client is disabled for this temporary mode. The saved machine policy values are restored by `OFF`. This is a browser-wide handoff: other domains then use the DNS servers configured on the network adapter, while only the two LEDERG namespaces use the Windows NRPT Google/Cloudflare DoH rules. Restart the browser after turning acceleration on. Verify policy application at `chrome://policy` or `browser://policy`; the standard personal Yandex Browser build may not honor every enterprise policy, in which case disable its Secure DNS setting manually or use the system-provider setting.
