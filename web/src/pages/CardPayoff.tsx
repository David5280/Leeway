// Paying off your debts, a section of Plan: whether the cards are going down,
// paycheck by paycheck, what they cost a month in interest, the three card
// plans drawn one at a time (where this paycheck goes and how the balance
// falls, CardPlanChart) with the owner's own marked,
// the month the owner wants them paid off by, when each card is paid off
// under the chosen plan, the interest the cards actually charged this past
// year, and which debt extra goes to first. Then every debt, loans included:
// the terms of each and how fast each order clears them all (DebtsSection).
// Settings keeps only the choice of plan; this is where the plans are
// compared with real figures, in bars more than words.

import { useAction } from '../api/hooks'
import { useUpdateSettings } from '../api/settings'
import { Card } from '../components/design/Card'
import { SectionHead } from '../components/design/SectionHead'
import { Shell } from '../components/Shell'
import { ErrorNote, LoadingOrError, Segmented, Setting } from '../components/ui'
import { useApp } from '../lib/app'
import { PLAN_SECTIONS } from './plan/sections'
import { DebtsSection } from './plan/Debts'
import { CardCost } from './plan/cards/CardCost'
import { CardDirection } from './plan/cards/CardDirection'
import { CardTimeline } from './plan/cards/CardTimeline'
import { DebtFreeBy } from './plan/cards/DebtFreeBy'
import { InterestPaid } from './plan/cards/InterestPaid'
import { CardPlanChart } from './plan/cards/CardPlanChart'
import {
  optionOf,
  OUTLOOK_NOTE,
  PAYOFF_ORDERS,
  type CardPlan,
  type MoneyPlan,
  type PayoffOrder,
} from './plan/cards/planText'

export function CardPayoffPage() {
  return (
    <Shell columns sections={PLAN_SECTIONS}>
      <h1>Paying off your debts</h1>
      <CardDirection />
      {/* What the cards cost needs only their balances and rates, not the plans. */}
      <CardCost />
      <PlansOrWhy />
      {/* Loans are paid off whether or not the card plans are worked out yet. */}
      <DebtsSection />
    </Shell>
  )
}

/** The plans once worked out; until then, why not or that they are loading. */
function PlansOrWhy() {
  const plan = useAction('get_money_plan')
  if (plan.data) return <Plans plan={plan.data} />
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
function Plans({ plan }: { plan: MoneyPlan }) {
  const { cardPlan, payoffOrder } = useApp().settings.savingsPlan
  const update = useUpdateSettings()
  const pick = (choice: CardPlan) => update.mutate({ savingsPlan: { cardPlan: choice } })
  const order = PAYOFF_ORDERS.find((one) => one.value === payoffOrder)!
  const option = optionOf(plan, cardPlan)
  return (
    <>
      {/* A save that fails is put back, so say why rather than let it look ignored. */}
      <ErrorNote error={update.error} />
      <Card static="form" label="How to pay them" className="stack-sm">
        <SectionHead icon="sliders" title="How to pay them" />
        <CardPlanChart plan={plan} chosen={cardPlan} onPick={pick} />
        <span className="small muted">{OUTLOOK_NOTE}</span>
      </Card>
      <DebtFreeBy plan={plan} />
      <CardTimeline plan={plan} option={option} />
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
