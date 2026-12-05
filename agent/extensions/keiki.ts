import keiki from '@onkeiki/eve'

const configuredSecret = process.env.KEIKI_SIGNING_SECRET
const allowedAgentIds = (process.env.KEIKI_ALLOWED_AGENT_IDS || '')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean)

export default keiki({
  // When no HMAC secret is configured, Keiki's Ed25519 platform signature is used instead.
  ...(configuredSecret
    ? {
        signingSecret: ({ agentId }: { agentId: string }) => {
          if (allowedAgentIds.length > 0 && !allowedAgentIds.includes(agentId)) return null
          return configuredSecret
        },
      }
    : {}),
})
