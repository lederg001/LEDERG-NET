# LEDERG NET AI Control Room

The AI Control Room is the owner/admin interface for the LEDERG AI Factory Durable Object. It uses the existing LEDERG NET session; it does not introduce another login.

## Shared agent room

- Shared durable team chat at `/api/factory/team/chat`.
- Posting a message creates a durable task and automatically assigns relevant specialist roles.
- Agents can read the shared transcript and post findings with `team_read_chat` and `team_post_message`.
- Tasks run through bounded Durable Object alarms, checkpoints and agent waves. Execution continues after the browser tab closes.

## FREE AI LAB

The FREE AI LAB is a live inventory and connection screen.

- It reads `surendranb/free-inference/data/providers.json` from the fixed GitHub source and rejects snapshots older than 14 days.
- It displays recent $0 model rows across modalities, provider access type (`api_key`, `login`, `bundled`), source status, free-tier category, card requirement, model ID, modality, context and published rate-limit fields.
- Search filters cover access, permanent/rate-limited free vs promo vs trial, modality, provider status and agent suitability. A separate live badge shows models that passed the tool-call probe.
- The provider catalogue is source metadata, not an execution manifest. Arbitrary URLs or code from GitHub records are never executed.

### What gets used by agents

The shared scheduler distributes independent agent inference calls in a bounded 1:1 round-robin between Workers AI and the verified free-provider/model pool. The external pool rotates across multiple provider/model pairs; unavailable or rate-limited routes fall back to Workers AI, while a Workers AI quota lock uses the verified external pool when one is available.

- Anonymous routes are fixed adapters only: Kilo AI Gateway and OVHcloud AI Endpoints. Models are discovered live and must pass a real `test_probe` function call.
- For providers requiring a key, the owner first connects their own key in FREE AI LAB. The server verifies the key, model availability and function calling, then stores the key encrypted using `FACTORY_VAULT_KEY`.
- The catalogue selector only proposes active, no-card, rate-limited-free models with suitable chat/code/reasoning/text modalities. Trial credits and temporary promos remain visible but are not automatically treated as unlimited free routes.
- Multiple verified model IDs may share one provider key. The fallback pool rotates among provider/model pairs. Live failures create backoff and quarantine states.
- Current supported keyed adapters include Groq, OpenRouter, Gemini, Cerebras, Mistral, Synap, SambaNova and Z.AI. The actual free eligibility of a model depends on the provider's current account tier and rate limits.

### Credential handling

The UI never shows a raw API key. It returns only a masked last-four hint and the encrypted-storage status. Keys accidentally committed to public GitHub repositories are not harvested, collected or used. The owner must supply their own provider key directly through the protected form. Key values are cleared from the browser input after the connection attempt.

Anonymous third-party providers may log requests under their own privacy policies. Recognized secrets are scrubbed before prompts are sent to anonymous inference endpoints; do not send confidential user data to public free endpoints.

## Autonomous LEDERG NET maintenance

The task composer defaults to `autonomous_maintenance` and supports a configurable duration and cycle count.

- Default run: 60 minutes and up to 12 bounded cycles.
- Every cycle reuses the saved repository snapshot/workspace, task notes and previous findings.
- The full-repository target is used when no service folder is supplied. When a service path is specified, edits stay inside that service.
- The team can plan, inspect, implement source edits in its isolated task workspace, run CI-backed checks, review and iterate.
- Proposed edits remain reviewable. The agents cannot merge to `main`, change Cloudflare production settings, overwrite production Workers or publish production deployments automatically.

## Access and boundaries

The service uses authenticated same-origin `/api/factory` routes. Provider status/discovery is owner/admin gated; connecting or disconnecting keys is owner-only. Long-running tasks use Durable Object alarms and do not depend on an open browser tab.

Agents may inspect public project source and prepare changes. GitHub publishing, Cloudflare Worker deployments and all production mutations remain owner-approved.


## GitHub App repository access

AI Factory supports a private GitHub App installation for `lederg001/LEDERG-NET`. This is preferred to a long-lived personal token.

- Install the app only on the `LEDERG-NET` repository.
- Grant repository `Contents: Read and write` and `Pull requests: Read and write`; Metadata is read-only.
- The owner enters App ID, Installation ID and PEM private key in the protected admin panel.
- The PEM is encrypted at rest with `FACTORY_VAULT_KEY`. The raw key is never returned by status endpoints or exposed to agents.
- AI Factory mints a short-lived installation token scoped to only `LEDERG-NET`, caches it encrypted, and refreshes it when it is within 60 seconds of expiry.
- App installation tokens live for one hour. The system never requests Administration, Actions, Workflows, Secrets or organization permissions.
- AI Factory Git publishing uses the App token for repository contents and Pull Request operations. Publication remains an owner-confirmed step.

Setup walkthrough: [GITHUB-APP-SETUP.md](./GITHUB-APP-SETUP.md).

The separate LEDERG CORE file-upload path still uses its existing `GITHUB_TOKEN` Worker secret in this release. Do not revoke that token until the Core storage path is separately migrated and tested.
