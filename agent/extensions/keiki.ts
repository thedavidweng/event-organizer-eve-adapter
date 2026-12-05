import keiki from '@onkeiki/eve'

const configuredSecret = process.env.KEIKI_SIGNING_SECRET
const allowedAgentIds = (process.env.KEIKI_ALLOWED_AGENT_IDS || '')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean)

export default keiki({
  signingSecret: ({ agentId }) => {
    if (!configuredSecret) return null
    if (allowedAgentIds.length > 0 && !allowedAgentIds.includes(agentId)) return null
    return configuredSecret
  },
})
