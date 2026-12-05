# Event Organizer eve Adapter

Thin [eve](https://eve.dev) + [Keiki](https://onkeiki.com) adapter for the Event Organizer Agent iMessage demo.

## Architecture

- eve owns the conversation, model loop, durable session state, and interactive choice behavior.
- `@onkeiki/eve` exposes Keiki's signed external-harness endpoint at `POST /keiki/v1/dispatch`.
- The `build_event_plan` eve tool calls the existing planner service at `POST /api/plan`; the planner source is not duplicated here.
- Keiki owns iMessage delivery. The adapter never sends outreach and never claims that a venue or partner was contacted.

Pinned compatibility pair: `eve@0.91.0` and `@onkeiki/eve@0.1.7`, matching the extension's supported eve API.

## Deploy and wire

1. Deploy this repository as a Vercel project. Set `KEIKI_SIGNING_SECRET` in the project environment. No provider model key is required when using the string AI Gateway model; production authenticates through the Vercel project's OIDC credentials.
2. Confirm `GET /eve/v1/health` responds on the production URL.
3. In Keiki, configure the Event Organizer agent's external push harness with the same signing secret and dispatch URL:
   `https://<deployment-host>/keiki/v1/dispatch`
4. Assign Davy's iMessage line/conversations to that Keiki agent.
5. Send a first iMessage such as: `Plan a Vancouver founder mixer for 120 people with AI infrastructure companies.`

Production must set `KEIKI_SIGNING_SECRET` and configure the same per-agent HMAC secret in Keiki. This binds dispatch access to the configured Keiki agent credential rather than allowing any Keiki-platform-signed agent traffic. `KEIKI_ALLOWED_AGENT_IDS` can optionally contain a comma-separated agent-id allowlist.

## Local verification

```bash
npm install
npm run typecheck
npm run build
KEIKI_SIGNING_SECRET=test-signing-secret npm exec -- eve dev --no-ui
KEIKI_SIGNING_SECRET=test-signing-secret node scripts/smoke-keiki-dispatch.mjs
```

A valid smoke dispatch should return `202 {"accepted":true}`. For a full reply loop, point `KEIKI_TEST_TURN_URL` at a request collector and run the deployment with model access.
