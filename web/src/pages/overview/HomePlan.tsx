// The paycheck plan on Home: what to pay before payday and what that gets
// the owner. Two cards under Leeway. The first is every dollar of this
// paycheck flowing into its step (DollarFlow.tsx), then each step in a short
// line (every card with its amount and what its extra saves), ticked off as
// the banks show it done, and how much to move to savings (ToSavings.tsx).
// The second is the chosen card plan beside paying only the minimums, as two
// bars, when their usual spending would get there instead (UsualDebtDate.tsx),
// how it stands for the owner's debt free date when one is set, then when each
// card is paid off. Every figure is the payday playbook's split or
// the money plan, the same reads Plan draws, so Home and Plan never disagree.
// Nothing until there is pay and a split, and no second card without card
// debt. Suggestions only: Leeway never moves money.

import type { CSSProperties } from 'react'
import type { Playbook } from '../../api/client'
import { useAction } from '../../api/hooks'
import { usePaydayPlaybook } from '../../api/playbook'
import { Card } from '../../components/design/Card'
import { Money } from '../../components/design/Money'
import { SectionHead } from '../../components/design/SectionHead'
import { NextUp } from '../../components/NextUp'
import { useApp } from '../../lib/app'
import { splitDrill } from '../../lib/drills/split'
import { dayLabel } from '../../lib/format'
import { nextPaycheck } from '../../lib/nextPaycheck'
import { PayoffRows, useTimelineDrill } from '../plan/cards/CardTimeline'
import { goalWords } from '../plan/cards/debtFreeText'
import { optionOf, type MoneyPlan } from '../plan/cards/planText'
import { UsualDebtDate } from '../plan/cards/UsualDebtDate'
import { StepMark } from '../plan/payday/PaycheckSplit'
import { DollarFlow } from '../plan/payday/DollarFlow'
import { ToSavingsRow } from '../plan/payday/ToSavings'
import {
  linePrecision,
  stepsDone,
  withBillsAsOne,
  type TrackedSplit,
} from '../plan/payday/splitText'
import {
  cardsDone,
  gainWords,
  homeSteps,
  planBars,
  showsPlan,
  stepState,
  stepWords,
  type PlanBar,
} from './homePlanText'

export function HomePlan() {
  const playbook = usePaydayPlaybook().data
  if (!playbook || !showsPlan(playbook)) return null
  return (
    <>
      <PayThese playbook={playbook} split={playbook.split!} />
      <PlanOutlook />
    </>
  )
}

/** This paycheck's jobs as one bar, then each step with its amount and where it stands. */
function PayThese({ playbook, split }: { playbook: Playbook; split: TrackedSplit }) {
  const { money, exact, settings } = useApp()
  const date = (iso: string) => dayLabel(iso, settings.locale)
  const steps = stepsDone(withBillsAsOne(split))
  const text = { money, exact }
  const drill = splitDrill(withBillsAsOne(split), {
    ...text,
    date,
    days: playbook.daysToSpend,
  })
  return (
    <Card drill={drill} label="Pay these before payday" className="stack-sm">
      <SectionHead
        icon="check"
        title="Pay these before payday"
        aside={
          <span className="small muted">
            {steps.done} of {steps.of} done
          </span>
        }
      />
      <DollarFlow split={split} toSavings={playbook.toSavings} />
      <span className="playbook-rows">
        {homeSteps(split).map((line, index) => (
          <span
            key={`${line.kind}-${index}`}
            className={`list-row job-row${line.done ? ' is-done' : ''}`}
          >
            <StepMark line={line} />
            <span className="grow playbook-row-words">
              <span className="playbook-row-name">{line.label}</span>
              <span className="small muted">{stepWords(line, text)}</span>
            </span>
            <span className="home-step-amount">
              <b className="num">
                <Money cents={line.amountCents} precision={linePrecision(line)} />
              </b>
              <span className="small split-progress">
                {stepState(line, playbook.today, text, date)}
              </span>
            </span>
          </span>
        ))}
      </span>
      <ToSavingsRow toSavings={playbook.toSavings} />
      {cardsDone(split) && <AfterThis />}
    </Card>
  )
}

/** What the next paycheck can do, once this one has no card left to pay. */
function AfterThis() {
  const horizon = useAction('get_horizon').data
  const next = horizon?.paychecks && nextPaycheck(horizon, horizon.paychecks)
  if (!next) return null
  return (
    <span className="small">
      <NextUp next={next} />
    </span>
  )
}

/** The chosen plan beside the minimums, then each card's month; nothing without card debt. */
function PlanOutlook() {
  const plan = useAction('get_money_plan').data
  if (!plan) return null
  return <Outlook plan={plan} />
}

function Outlook({ plan }: { plan: MoneyPlan }) {
  const { settings, money } = useApp()
  const { cardPlan } = settings.savingsPlan
  const option = optionOf(plan, cardPlan)
  const drill = useTimelineDrill(plan, option)
  if (option.outlook.debts.length === 0) return null
  return (
    <Card
      drill={drill}
      below={<PayoffRows option={option} />}
      label="What your plan gets you"
      className="stack-sm"
    >
      <SectionHead icon="loan" title="What your plan gets you" />
      <span className="small">{gainWords(option, settings.locale, money)}</span>
      <UsualDebtDate />
      {plan.debtFreeGoal && (
        <span className="small">
          <b>Your date:</b> {goalWords(plan.debtFreeGoal, settings.locale, money)}
        </span>
      )}
      <PlanBars bars={planBars(plan, cardPlan, settings.locale)} />
    </Card>
  )
}

/** Each plan's time to debt free as a bar against the slowest, with its interest in all. */
function PlanBars({ bars }: { bars: PlanBar[] }) {
  return (
    <span className="payoff-rows">
      {bars.map((bar) => {
        const width = { '--w': `${Math.round(bar.share * 1000) / 10}%` } as CSSProperties
        // The minimums are only a yardstick, so their bar is quiet rather than red.
        const tone = bar.cardPlan === 'minimums' && bars.length > 1 ? ' is-slow' : ''
        return (
          <span key={bar.cardPlan} className="payoff-row">
            <span className="payoff-name">{bar.label}</span>
            <span className="payoff-month">{bar.debtFree}</span>
            <span className="payoff-track" aria-hidden="true">
              <span className={`payoff-fast${tone}`} style={width} />
            </span>
            <span className="small muted">
              <Money cents={bar.interestCents} tone="neutral" /> interest in all
            </span>
          </span>
        )
      })}
    </span>
  )
}
