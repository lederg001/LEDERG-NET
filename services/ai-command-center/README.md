# LEDERG NET AI Control Room

The AI Control Room is a same-origin administration view for the existing LEDERG AI Factory Durable Object.

## Features

- Shared durable team chat at `/api/factory/team/chat`.
- Posting a message creates a task automatically.
- Specialist roles are selected by deterministic keyword routing; the lead agent is always included.
- Agents can read the shared transcript and post findings with `team_read_chat` and `team_post_message`.
- Tasks still run through the existing scanner, bounded Durable Object alarms, checkpoints and agent waves.
- The panel polls the API; it does not require the page to remain open for task execution.

## AI provider access

Workers AI remains the default provider and does not require each agent to have a separate user API key. Its quota is controlled by Cloudflare. Optional external providers must be connected by the owner through the AI Factory vault; keys are encrypted server-side and are never placed in this static service.

The static provider catalog links to public GitHub directories of provider documentation. It deliberately does not collect or reuse keys accidentally published in GitHub repositories.

Ollama's local API can run without an API key on the same machine, but it is not automatically reachable from the cloud Durable Object. Bridging it into the remote agent runtime requires a separately secured network path.

## Access and boundaries

The service uses the existing LEDERG NET account and same-origin authenticated `/api/factory` routes. The Factory Worker checks owner/admin roles. No second login is introduced.

Agents may inspect the public repository and prepare reviewable workspace changes. GitHub publishing, Cloudflare Worker deployments and all production mutations remain owner-approved.
