# LEDERG NET AI Control Room

The AI Control Room is a same-origin administration view for the existing LEDERG AI Factory Durable Object.

## Features

- Shared durable team chat at `/api/factory/team/chat`.
- Posting a message creates a task automatically.
- Specialist roles are selected by deterministic keyword routing; the lead agent is always included.
- Agents can read the shared transcript and post findings with `team_read_chat` and `team_post_message`.
- Tasks still run through the existing scanner, bounded Durable Object alarms, checkpoints and agent waves.
- The panel polls the API; it does not require the page to remain open for task execution.

## Automatic free-provider discovery

AI Factory checks the GitHub-hosted machine catalog at `surendranb/free-inference/data/providers.json`, rejects data older than 14 days, and filters to active $0 chat/code/reasoning models.

Two fixed anonymous adapters are live-probed without an API key:

- Kilo AI Gateway: public `GET /api/v1/models`; only models listed as zero-price/free are tested. Anonymous free models are subject to Kilo's IP rate limits.
- OVHcloud AI Endpoints: documented anonymous mode, tested against the official tool-calling route and throttled to no more than one request per model every 30 seconds.

For already configured Groq, OpenRouter, Gemini, Cerebras and Mistral keys, the discovery flow selects a $0 model from the catalog and verifies that it can return a function call. Only verified models are added as free fallback candidates.

Workers AI remains primary. Free providers are used as fallback sources when Workers AI is unavailable or its quota is exhausted. Model/API availability is rechecked periodically, and no paid model is automatically selected. Do not scrape exposed secrets from public GitHub repositories.

## AI provider access

Workers AI remains the default provider and does not require each agent to have a separate user API key. Its quota is controlled by Cloudflare. Optional external providers must be connected by the owner through the AI Factory vault; keys are encrypted server-side and are never placed in this static service.

The static provider catalog links to public GitHub directories of provider documentation. It deliberately does not collect or reuse keys accidentally published in GitHub repositories.

Ollama's local API can run without an API key on the same machine, but it is not automatically reachable from the cloud Durable Object. Bridging it into the remote agent runtime requires a separately secured network path.

## Access and boundaries

The service uses the existing LEDERG NET account and same-origin authenticated `/api/factory` routes. The Factory Worker checks owner/admin roles. No second login is introduced.

Agents may inspect the public repository and prepare reviewable workspace changes. GitHub publishing, Cloudflare Worker deployments and all production mutations remain owner-approved.
