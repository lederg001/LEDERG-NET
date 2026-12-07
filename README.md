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
