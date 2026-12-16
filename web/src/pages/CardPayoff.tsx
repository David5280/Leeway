// Paying off your cards, a section of Plan: what the cards cost a month in
// interest, the three plans drawn one at a time (where this paycheck goes
// and how the balance falls, CardPlanChart), with the owner's own marked, the month the owner wants them paid off by, when each card is
// paid off under the chosen plan, the interest the
// cards actually charged this past year, and which card extra goes to first.
// Settings keeps only the choice of plan; this is where the plans are
// compared with real figures, in bars more than words.
// Every debt, loans included, is under Wealth's Debts, linked after the plans.

import { useAction } from '../api/hooks'
import { useUpdateSettings } from '../api/settings'
import { Card } from '../components/design/Card'
import { LinkRows } from '../components/LinkRows'
import { SectionHead } from '../components/design/SectionHead'
import { Shell } from '../components/Shell'
import { ErrorNote, LoadingOrError, Segmented, Setting } from '../components/ui'
import { useApp } from '../lib/app'
import { PLAN_SECTIONS } from './plan/sections'
import { paths } from '../routes'
import { CardCost } from './plan/cards/CardCost'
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
      <h1>Paying off your cards</h1>
      <PlansOrWhy />
      {/* Last, so on a wide screen it fills the shortest column rather than leaving one bare. */}
      <LinkRows
        label="Every debt"
        rows={[
          {
            to: paths.debts(),
            label: 'All your debts',
            icon: 'loan',
            detail: 'Loans too, with what each costs and when it is paid off',
          },
        ]}
      />
    </Shell>
  )
}

/** The plans once worked out; until then, why not or that they are loading. */
function PlansOrWhy() {
  const plan = useAction('get_money_plan')
  if (plan.data) return <Plans plan={plan.data} />
  if (plan.data === undefined) return <LoadingOrError error={plan.error} />
  return (
    <Card static="words" label="Paying off your cards">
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
      <CardCost />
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
