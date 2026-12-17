// Cash that could earn more, on How much you save: when checking holds well
// more than it needs before payday, how much could sit in savings and
// roughly what it would earn there. The assumed savings rate is in the
// words, since the figure means nothing without it. The card opens the math;
// it never moves money. When nothing is spare it says why in one line, so the
// question the card answers is never left hanging.

import type { ReactNode } from 'react'
import type { Output } from '../../api/client'
import { useAction } from '../../api/hooks'
import { Card } from '../../components/design/Card'
import { Money } from '../../components/design/Money'
import { SectionHead } from '../../components/design/SectionHead'
import { LoadingOrError } from '../../components/ui'
import { useApp } from '../../lib/app'
import { IDLE_CASH_TITLE, idleCashDrill } from '../../lib/drills/idleCash'
import { dayLabel } from '../../lib/format'

type IdleCash = Output<'get_idle_cash'>
type Reason = NonNullable<IdleCash['reason']>

/** Why no move to savings is suggested, by the server's reason. */
export const NOT_SUGGESTED: Record<Reason, string> = {
  overdrawn: 'An account is overdrawn, so no cash should move to savings right now.',
  tight: 'Cash is tight before payday, so checking needs what it holds.',
  no_balance: "Checking's balance isn't known yet, so there's nothing to suggest.",
  no_payday: "Payday isn't known yet, so Leeway can't tell what checking needs until then.",
  no_spending_history:
    "There isn't enough spending history yet to tell what checking needs until payday.",
  not_enough_extra: 'Checking holds about what it needs until payday, with little to spare.',
}

export function IdleCashCard() {
  const idle = useAction('get_idle_cash')
  const head = <SectionHead icon="piggy" title={IDLE_CASH_TITLE} />
  if (!idle.data) {
    return (
      <Card static="empty" label={IDLE_CASH_TITLE} className="stack-sm">
        {head}
        <LoadingOrError error={idle.error} label="Loading cash that could earn more" />
      </Card>
    )
  }
  // The server gives a reason exactly when it suggests nothing.
  if (idle.data.reason) {
    return (
      <Card static="words" label={IDLE_CASH_TITLE} className="stack-sm">
        {head}
        {/* Never red: holding cash in checking is not a problem, only a missed chance. */}
        <p className="small muted">{NOT_SUGGESTED[idle.data.reason]}</p>
      </Card>
    )
  }
  return <SpareCash check={idle.data} head={head} />
}

/** The spare cash, what it could earn, and the math behind it. */
function SpareCash({ check, head }: { check: IdleCash; head: ReactNode }) {
  const { settings } = useApp()
  return (
    <Card
      drill={idleCashDrill(check, (iso) => dayLabel(iso, settings.locale))}
      label={IDLE_CASH_TITLE}
      className="stack-sm"
    >
      {head}
      <p style={{ fontSize: 17 }}>
        <Money cents={check.idleCents} className="mid-number" /> in checking isn&apos;t needed
        before payday.
      </p>
      <span className="small muted">
        In savings at an assumed {check.apyPercent}% APY, it would earn about{' '}
        <Money cents={check.yearlyInterestCents} /> a year.
      </span>
    </Card>
  )
}
