# Keiki + Eve setup

This is the operational setup used for the hackathon deployment.

## Deployed services

| Component | Production URL |
|---|---|
| Eve adapter | https://event-organizer-eve-adapter.vercel.app |
| Eve health check | https://event-organizer-eve-adapter.vercel.app/eve/v1/health |
| Keiki dispatch | https://event-organizer-eve-adapter.vercel.app/keiki/v1/dispatch |
| Planner app | https://event-organizer-agent.vercel.app |
| Planner API | https://event-organizer-agent.vercel.app/api/plan |

## Versions

- Node.js 24
- `eve@0.91.0`
- `@onkeiki/eve@0.1.7`

The pinned pair matters: `@onkeiki/eve@0.1.7` is built against the Eve 0.91 extension/event API. Eve 1.x changed those APIs and was not used for the same-day integration.

## Required environment variables

Set these on the Vercel project:

| Variable | Purpose |
|---|---|
| `KEIKI_SIGNING_SECRET` | Keiki-generated per-agent `whsec_...` HMAC secret |
| `KEIKI_ALLOWED_AGENT_IDS` | Comma-separated Keiki agent ids accepted by this deployment |
| `PLANNER_BASE_URL` | Optional planner override; defaults to the production planner |

Do not put the broad Keiki developer API key in this project. The adapter uses only the signed dispatch and short-lived turn credentials.

No provider model key is required for the configured string model when the Vercel project uses OIDC-backed AI Gateway authentication.

## Keiki configuration

Keiki agent used for the demo:

- name: `Event Organizer Agent`
- harness: `external`
- mode: `push`
- tool mode: `direct`
- dispatch URL: `https://event-organizer-eve-adapter.vercel.app/keiki/v1/dispatch`
- signing secret: generated from Keiki's harness signing-secret endpoint and stored as `KEIKI_SIGNING_SECRET`
- shared iMessage line: `+1 (779) 625-1378`
- join code: `K-PJ5KSV`

The shared line is free for a small number of test messages. No dedicated line purchase, paid add-on, or customer outreach is required.

## First-user flow

1. On an iPhone, text `K-PJ5KSV` to `+1 (779) 625-1378`.
2. After the shared line binds the conversation, send a vague brief such as `I want to organize an event in Vancouver` to exercise the interactive intake path.
3. Answer the poll or numbered fallback.
4. The agent calls the planner and replies with the strongest direction, evidence-aware venue shortlist, partner angle, plan URL, and next decision.

For a complete brief, the agent may skip clarification and go directly to planning. That is intentional: it avoids interrogating users when reasonable defaults are enough.

## Deployment verification

```bash
curl -i https://event-organizer-eve-adapter.vercel.app/eve/v1/health
```

Expected: HTTP 200.

An unsigned dispatch should fail closed:

```bash
curl -i -X POST \
  https://event-organizer-eve-adapter.vercel.app/keiki/v1/dispatch \
  -H 'content-type: application/json' \
  --data '{}'
```

Expected: HTTP 401.

For local signed smoke verification:

```bash
npm install
npm run typecheck
npm run build
KEIKI_SIGNING_SECRET=test-signing-secret npm exec -- eve dev --no-ui
KEIKI_SIGNING_SECRET=test-signing-secret node scripts/smoke-keiki-dispatch.mjs
```

Expected: `202 {"accepted":true}`.

## Operational notes

- Keiki turn timeout can be up to 10 minutes, but Vercel Hobby functions are limited to 300 seconds. Keep demo turns concise.
- The planner currently performs the research synchronously; venue-heavy plans can take tens of seconds.
- Keiki playground/test turns are intentionally held back, so `ask_question` can report unavailable there even though the production path and schema negotiation are exercised.
- Native iMessage poll presentation depends on the exact line/channel capability. Keiki owns the fallback to numbered text.
