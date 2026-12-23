// Connecting an AI assistant: the connector address and steps, connected apps and keys.

import { useApp } from '../../lib/app'
import { AgentKeys } from './agent/AgentKeys'
import { ConnectedApps } from './agent/ConnectedApps'
import { ConnectSteps } from './agent/ConnectSteps'
import { SummarySetting } from './agent/SummarySetting'
import { Section } from './Section'

export function AgentSection() {
  const { status } = useApp()
  const address = `${status.publicUrl ?? window.location.origin}/mcp`

  return (
    <Section id="agent" title="AI assistant">
      <ConnectSteps address={address} />
      <ConnectedApps />
      <AgentKeys />
      <SummarySetting />
      <span className="small muted">
        Nothing connected here can move money, pay a bill or see your bank sign-in. Once connected,
        ask it for a money check-in.
      </span>
    </Section>
  )
}
