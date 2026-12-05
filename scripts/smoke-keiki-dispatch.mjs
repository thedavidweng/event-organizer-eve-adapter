#!/usr/bin/env node
import { createHmac } from 'node:crypto'

const baseUrl = (process.env.EVE_BASE_URL || 'http://127.0.0.1:2000').replace(/\/$/, '')
const secret = process.env.KEIKI_SIGNING_SECRET || 'test-signing-secret'
const turnUrl = process.env.KEIKI_TEST_TURN_URL || 'http://127.0.0.1:9/turn/test'
const suffix = `${Date.now()}`

const payload = {
  type: 'keiki.turn',
  version: 1,
  turnId: `turn_smoke_${suffix}`,
  agentId: 'agent_smoke',
  conversationId: `conv_smoke_${suffix}`,
  heldBack: false,
  silent: false,
  quietLoop: false,
  channel: { channel: 'imessage' },
  messages: [
    {
      messageId: `msg_smoke_${suffix}`,
      text: 'Plan a Vancouver founder mixer for 120 people with AI infrastructure companies.',
    },
  ],
  history: [],
  context: {},
  instructions: '',
  keiki: {
    apiBase: turnUrl.replace(/\/turn\/.*$/, ''),
    turnUrl,
    mcpUrl: turnUrl.replace(/\/turn\/.*$/, '/mcp'),
  },
  deadline: new Date(Date.now() + 5 * 60_000).toISOString(),
}

const rawBody = JSON.stringify(payload)
const timestamp = Math.floor(Date.now() / 1000).toString()
const signature = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex')
const response = await fetch(`${baseUrl}/keiki/v1/dispatch`, {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    'keiki-signature': `t=${timestamp},v1=${signature}`,
    'keiki-turn-id': payload.turnId,
    'keiki-turn-token': `turn-token-smoke-${suffix}`,
  },
  body: rawBody,
})

console.log(response.status, await response.text())
if (response.status !== 202) process.exit(1)
