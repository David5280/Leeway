// Paying off your cards, a tap deeper from Plan: the chosen card plan with the
// month every card is clear and the interest it saves against Minimums only,
// the three plans side by side as the picker, each card's timeline under the
// chosen plan, and which card extra goes to first. Settings keeps only the
// choice of plan; this is where the plans are compared with real figures.
// Every debt, loans included, is under Wealth's Debts, linked after the plans.

import { useAction } from '../api/hooks'
import { useUpdateSettings } from '../api/settings'
import { BackLink } from '../components/BackLink'
import { Card } from '../components/design/Card'
import { LinkRows } from '../components/LinkRows'
import { SectionHead } from '../components/design/SectionHead'
import { Shell } from '../components/Shell'
import { ErrorNote, LoadingOrError, Segmented, Setting } from '../components/ui'
import { useApp } from '../lib/app'
import { paths } from '../routes'
import { CardTimeline } from './plan/cards/CardTimeline'
import { PlanLead } from './plan/cards/PlanLead'
import { PlanTiles } from './plan/cards/PlanTiles'
import {
  optionOf,
  PAYOFF_ORDERS,
  type CardPlan,
  type MoneyPlan,
  type PayoffOrder,
} from './plan/cards/planText'

export function CardPayoffPage() {
  return (
    <Shell columns>
      {/* One block, so on a wide screen it runs across both columns. */}
      <div className="stack-sm">
        <BackLink to={paths.plan()} label="Plan" />
        <h1>Paying off your cards</h1>
      </div>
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
      <PlanLead plan={plan} option={option} />
      {/* A save that fails is put back, so say why rather than let it look ignored. */}
      <ErrorNote error={update.error} />
      <Card static="form" label="Compare the plans" className="stack-sm">
        <SectionHead icon="sliders" title="Compare the plans" />
        <PlanTiles plan={plan} chosen={cardPlan} onPick={pick} />
      </Card>
      <CardTimeline option={option} minimums={optionOf(plan, 'minimums')} />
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
