# LEDERG Services

Independent LEDERG products developed inside the LEDERG NET repository live in a separate folder per service.

## Required layout

Create one directory per product:

```
services/<service-slug>/
  README.md
  index.html
  app.js
  styles.css
  worker/
  tests/
```

Keep each service self-contained. Put shared portal integrations in the smallest possible adapter and document its API and authentication bridge.

## Rules

- Use lowercase URL-safe slugs: letters, digits and hyphens.
- Keep service-specific code, assets, documentation and tests in its folder.
- Do not duplicate the LEDERG identity system. Use the existing LEDERG NET login/session bridge.
- Do not embed API keys, passwords, cookies or Cloudflare secrets in static assets.
- External writes, mail sending, Git publishing, and production deployments require owner approval.
- The GitHub Pages workflow copies this directory into the published artifact; a service can therefore be previewed under `/services/<service-slug>/` when it contains an `index.html`.
