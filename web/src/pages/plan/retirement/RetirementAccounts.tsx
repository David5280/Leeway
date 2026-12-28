// What is put away for retirement today, first on the page: each account with
// its balance and everything it holds. Tapping one opens its own page. Not
// there without a retirement account.

import { Card } from '../../../components/design/Card'
import { KeyFigure } from '../../../components/design/KeyFigure'
import { SectionHead } from '../../../components/design/SectionHead'
import { useRetirementAccounts, type RetirementAccount } from '../../../lib/retirementAccounts'
import { paths } from '../../../routes'
import { HoldingRow } from '../../accounts/HoldingsCard'

export function RetirementAccounts() {
  return useRetirementAccounts().map((account) => (
    <AccountCard key={account.id} account={account} />
  ))
}

function AccountCard({ account: { id, name, cents, held } }: { account: RetirementAccount }) {
  return (
    <Card to={paths.account(id)} label={name} className="stack-sm">
      <SectionHead icon="growth" title={name} />
      <KeyFigure label="Balance today" cents={cents} />
      {held?.holdings.map((holding) => (
        <HoldingRow key={holding.securityId} holding={holding} totalCents={held.valueCents} />
      ))}
    </Card>
  )
}
