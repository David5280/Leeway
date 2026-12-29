// The cards on paying off debts, which both of its pages are drawn around,
// the current one and the rebuilt one: whether the cards are going down, what
// they cost a month in interest, which way to pay costs nothing now, what is
// on a 0% payment plan, the three card plans drawn one at a time with the
// owner's own marked, the month the owner wants them paid off by, when each
// card is paid off under the chosen plan, the interest the cards actually
// charged this past year, and which debt extra goes to first. Then every
// debt, loans included: the terms of each and how fast each order clears
// them all (DebtsSection).

import { useAction } from '../../../api/hooks'
import { useUpdateSettings } from '../../../api/settings'
import { Card } from '../../../components/design/Card'
import { SectionHead } from '../../../components/design/SectionHead'
import { ErrorNote, LoadingOrError, Segmented, Setting } from '../../../components/ui'
import { useApp } from '../../../lib/app'
import { DebtsSection } from '../Debts'
import { CardCost } from './CardCost'
import { CardDirection } from './CardDirection'
import { CardPlanChart } from './CardPlanChart'
import { CardTimeline } from './CardTimeline'
import { DebtFreeBy } from './DebtFreeBy'
import { InterestPaid } from './InterestPaid'
import { PaymentPlans } from './PaymentPlans'
import {
  optionOf,
  OUTLOOK_NOTE,
  PAYOFF_ORDERS,
  type CardPlan,
  type MoneyPlan,
  type PayoffOrder,
} from './planText'
import { UsualDebtDate } from './UsualDebtDate'
import { WhatToPayWithCard } from './WhatToPayWith'

interface Drawn {
  /** Whether the page draws how the cards moved, what to pay with and when each is paid off, so no card repeats it. */
  drawnAbove?: boolean
}

export function DebtCards({ drawnAbove = false }: Drawn) {
  return (
    <>
      {!drawnAbove && <CardDirection />}
      {/* What the cards cost needs only their balances and rates, not the plans. */}
      <CardCost />
      {!drawnAbove && <WhatToPayWithCard />}
      <PaymentPlans />
      <PlansOrWhy drawnAbove={drawnAbove} />
      {/* Loans are paid off whether or not the card plans are worked out yet. */}
      <DebtsSection />
    </>
  )
}

/** The plans once worked out; until then, why not or that they are loading. */
function PlansOrWhy({ drawnAbove }: Drawn) {
  const plan = useAction('get_money_plan')
  if (plan.data) return <Plans plan={plan.data} drawnAbove={drawnAbove} />
  if (plan.data === undefined) return <LoadingOrError error={plan.error} />
  return (
    <Card static="words" label="Card plans">
      <p className="small muted">
        Once Leeway knows your pay schedule and your spending, it compares the card plans with your
        own cards here.
      </p>
    </Card>
  )
}

/** Everything the plans show, once they are worked out. */
function Plans({ plan, drawnAbove }: Drawn & { plan: MoneyPlan }) {
  const { cardPlan, payoffOrder } = useApp().settings.savingsPlan
  const update = useUpdateSettings()
  const pick = (choice: CardPlan) => update.mutate({ savingsPlan: { cardPlan: choice } })
  const order = PAYOFF_ORDERS.find((one) => one.value === payoffOrder)!
  return (
    <>
      {/* A save that fails is put back, so say why rather than let it look ignored. */}
      <ErrorNote error={update.error} />
      <Card static="form" label="How to pay them" className="stack-sm">
        <SectionHead icon="sliders" title="How to pay them" />
        <CardPlanChart plan={plan} chosen={cardPlan} onPick={pick} />
        <span className="small muted">{OUTLOOK_NOTE}</span>
        {/* The rebuilt page says it beside its own picture. */}
        {!drawnAbove && <UsualDebtDate />}
      </Card>
      <DebtFreeBy plan={plan} />
      {!drawnAbove && <CardTimeline plan={plan} option={optionOf(plan, cardPlan)} />}
      <InterestPaid />
      <Card static="form" label="Extra goes first to" className="stack-sm">
        <Setting label="Extra goes first to" hint={order.about}>
          <Segmented
            label="Extra goes first to"
            value={payoffOrder}
            options={PAYOFF_ORDERS}
            onChange={(choice: PayoffOrder) =>
              update.mutate({ savingsPlan: { payoffOrder: choice } })
            }
          />
        </Setting>
      </Card>
    </>
  )
}
