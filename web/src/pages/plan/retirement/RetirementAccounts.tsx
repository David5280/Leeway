// What is put away for retirement today, first on the page: each account with
// its balance, how it has grown and everything it holds. Tapping one opens the
// math, or its own page while there is none. Not there without a retirement account.

import { Card } from '../../../components/design/Card'
import { KeyFigure } from '../../../components/design/KeyFigure'
import { SectionHead } from '../../../components/design/SectionHead'
import { GrowthChart } from '../../../components/GrowthChart'
import { GrowthLine } from '../../../components/GrowthLine'
import { growthDrill } from '../../../lib/drills/investmentGrowth'
import type { Held } from '../../../lib/investmentGrowth'
import { useRetirementAccounts, type RetirementAccount } from '../../../lib/retirementAccounts'
import { paths } from '../../../routes'
import { HoldingRow } from '../../accounts/HoldingsCard'

export function RetirementAccounts() {
  return useRetirementAccounts().map((account) => (
    <AccountCard key={account.id} account={account} />
  ))
}

/** One account, with its growth where its trades tell it; its bank may share no more than a balance. */
function AccountCard({ account: { id, name, note, cents, held } }: { account: RetirementAccount }) {
  const heading = (
    <>
      <SectionHead icon="growth" title={name} />
      {note && <span className="small muted">{note}</span>}
      <KeyFigure label="Balance today" cents={cents} />
    </>
  )
  if (!held?.growth) {
    return (
      <Card to={paths.account(id)} label={name} className="stack-sm">
        {heading}
        {held && <HoldingRows held={held} />}
      </Card>
    )
  }
  return (
    <Card
      drill={growthDrill(name, held, held.growth)}
      label={name}
      className="stack-sm"
      below={
        <>
          <GrowthChart accountId={id} growth={held.growth} />
          <HoldingRows held={held} />
        </>
      }
    >
      {heading}
      <span>
        <GrowthLine growth={held.growth} />
      </span>
    </Card>
  )
}

const HoldingRows = ({ held }: { held: Held }) =>
  held.holdings.map((holding) => (
    <HoldingRow key={holding.securityId} holding={holding} held={held} />
  ))
