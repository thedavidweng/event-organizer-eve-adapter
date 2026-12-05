# Event Organizer Agent — Eve + Keiki Adapter

Production Eve adapter that puts the Event Organizer Agent on iMessage through Keiki. Eve owns the agent loop, Keiki owns the messaging line, and the existing planner service produces evidence-backed venue, partner, and outreach plans.

## Judge links

| Link | URL |
|---|---|
| Live planner app | https://event-organizer-agent.vercel.app |
| Example generated plan | https://event-organizer-agent.vercel.app/plan/b7601638ec |
| Eve adapter health | https://event-organizer-eve-adapter.vercel.app/eve/v1/health |
| Demo video | https://event-organizer-eve-adapter.vercel.app/demo.mp4 |
| Planner source | https://github.com/thedavidweng/event-organizer-agent |

Shared iMessage demo line: **+1 (779) 625-1378**; include **K-PJ5KSV** in the first text. The shared line has limited free test credits.

## What it does

1. Receives signed Keiki external-harness turns at `POST /keiki/v1/dispatch`.
2. Runs the Eve agent loop with durable per-conversation state.
3. Uses `ask_question` through Keiki for interactive iMessage choices, with numbered-text fallback where needed.
4. Calls the planner's structured `POST /api/plan` endpoint through the Eve `build_event_plan` tool.
5. Replies in concise iMessage language with the strongest venue direction, evidence, caveats, a shareable plan link, and one next decision.

Vancouver is the demo home market and the default city. If a user names another city, the adapter preserves that city and plans for it instead.

## Architecture

```text
iPhone Messages
      │ inbound / poll answer / outbound iMessage
      ▼
Keiki shared iMessage line
      │ signed external-harness push
      ▼
POST /keiki/v1/dispatch  (@onkeiki/eve)
      │
      ▼
Eve agent loop on Vercel
      ├── ask_user_choice → turn-scoped Keiki MCP ask_question
      └── build_event_plan → POST https://event-organizer-agent.vercel.app/api/plan
                                      │
                                      ▼
                        evidence-backed event plan + editable plan URL
```

Detailed diagrams and request flow: [docs/architecture.md](docs/architecture.md).
Keiki/Vercel setup and verification: [docs/keiki-eve-setup.md](docs/keiki-eve-setup.md).

## Repository layout

```text
agent/
  agent.ts                    Eve model/runtime declaration
  instructions.md             Event Organizer behavior and Vancouver defaults
  extensions/keiki.ts         Keiki extension, HMAC resolver, agent allowlist
  tools/build_event_plan.ts   Planner-service tool
  tools/ask_user_choice.ts    Turn-scoped Keiki ask_question bridge
scripts/
  smoke-keiki-dispatch.mjs    Signed dispatch smoke test
docs/
  architecture.md             System and turn flow
  keiki-eve-setup.md          Deployment and Keiki wiring guide
public/
  demo.mp4                    1:45 hackathon demo video
```

## Security model

- Production requires Keiki's per-agent HMAC signing secret in `KEIKI_SIGNING_SECRET`.
- `KEIKI_ALLOWED_AGENT_IDS` restricts accepted dispatches to the intended Keiki agent.
- Unsigned or incorrectly signed dispatches are rejected before the Eve session is created.
- The adapter never receives or stores the broad Keiki developer API key.
- The turn token is short-lived, turn-scoped, and never logged or persisted by adapter code.
- The agent never claims it contacted a venue or partner; outreach remains a human-approved draft.

## Verified production path

- `GET /eve/v1/health` returns 200 on the production deployment.
- Keiki external harness status is connected and reachable in push/direct-tool mode.
- A controlled Keiki harness turn completed end to end with a planner-backed Vancouver event plan.
- A two-turn interactive test exercised the turn-scoped `ask_question` bridge and later-answer continuation in the same Eve session.

## Local verification

Requires Node.js 24.

```bash
npm install
npm run typecheck
npm run build
KEIKI_SIGNING_SECRET=test-signing-secret npm exec -- eve dev --no-ui
KEIKI_SIGNING_SECRET=test-signing-secret node scripts/smoke-keiki-dispatch.mjs
```

A valid smoke dispatch returns `202 {"accepted":true}`. Full conversational verification requires model access through Eve/Vercel AI Gateway and a reachable turn-scoped Keiki MCP endpoint.

## Technology

Pinned compatibility pair: `eve@0.91.0` + `@onkeiki/eve@0.1.7`. The deployment uses Vercel OIDC/AI Gateway model auth; no separate provider model key is required.
