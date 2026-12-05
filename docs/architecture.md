# Architecture

## System boundaries

The adapter is deliberately thin. Each service owns one layer:

- **Keiki** owns iMessage receipt and delivery, shared-line joining, conversation identity, native polls or numbered fallback, turn tracing, and the short-lived turn token.
- **Eve** owns the model loop, agent instructions, tool selection, durable per-conversation session state, and continuation when a poll answer arrives later.
- **This adapter** connects those two runtimes and exposes exactly two domain tools: `build_event_plan` and `ask_user_choice`.
- **The planner service** owns event research, comparable-event analysis, venue and partner synthesis, editable plan pages, and approval state.

The planner source lives in [thedavidweng/event-organizer-agent](https://github.com/thedavidweng/event-organizer-agent); it is not duplicated here.

## Request flow

```text
1. Contact texts the shared iMessage line with K-PJ5KSV
2. Keiki binds the contact to the Event Organizer Agent
3. Keiki creates a signed external-harness turn
4. Keiki POSTs the turn to /keiki/v1/dispatch
5. @onkeiki/eve verifies the per-agent HMAC signature and agent allowlist
6. Eve opens or resumes the channel-local session for agent + conversation
7. The Eve model reads agent/instructions.md and chooses tools
8. build_event_plan calls the planner service when a brief is ready
9. ask_user_choice calls turn-scoped Keiki ask_question when clarification is needed
10. Eve returns concise reply text through the Keiki turn API
11. Keiki delivers the reply/poll to iMessage and records the turn trace
```

## Interactive-question flow

`ask_user_choice` is an Eve-visible static tool, but the actual user-facing question is sent by Keiki:

```text
Eve tool call
  → initialize turn-scoped Keiki MCP session
  → tools/list
  → locate ask_question and adapt arguments to its schema
  → tools/call ask_question
  → return sent/answered state to Eve
```

If Keiki does not return an answer immediately, Eve ends that turn after at most one short fallback instruction. A poll vote, number, or free-text answer arrives as a later inbound message in the same Eve session, so the agent can continue without losing the event brief.

## Vancouver behavior

Vancouver is the product's demo home market:

- omitted or blank city input defaults to `Vancouver`;
- common Vancouver spellings such as `Vancouver BC` normalize to the planner spelling `Vancouver`;
- the agent is instructed to state the Vancouver assumption when the user omitted a city;
- explicit non-Vancouver cities are preserved rather than rewritten.

This avoids accidentally drifting into San Francisco examples while keeping the planner city-agnostic.

## Security and failure containment

- Dispatch authentication uses Keiki's per-agent HMAC signing secret, not the broad developer API key.
- `KEIKI_ALLOWED_AGENT_IDS` prevents other Keiki agents from using the deployment merely because they can produce platform-signed traffic.
- The extension returns no signing secret for unknown agents, so those requests fail before session creation.
- The broad Keiki developer API key is not present in this service.
- The adapter treats planner data as research evidence, not confirmation of availability, cost, capacity, or outreach.

## Deployment shape

The Eve compiler produces a Nitro/Vercel serverless deployment. Static files in `public/` are served beside the Eve endpoints; `public/demo.mp4` is the judge-facing demo video. Production model auth uses Vercel OIDC/AI Gateway, so no provider model key is committed or configured manually.
