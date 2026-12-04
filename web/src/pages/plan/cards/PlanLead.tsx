// The card payoff page's lead: the chosen plan by name, the month every card
// is clear, what it costs and saves against Minimums only, and what it does
// with this paycheck. Tapping it shows the interest saved worked out, card
// by card: the chosen plan's, or with Minimums only chosen, that of the plan
// that would save the most, which the lead's line names. The note on what the
// dates assume sits here, beside the figures it shapes, rather than at the
// foot of the page.

import { Card } from '../../../components/design/Card'
import { Money } from '../../../components/design/Money'
import { SectionHead } from '../../../components/design/SectionHead'
import { useApp } from '../../../lib/app'
import { cardPayoffDrill } from '../../../lib/drills/cardPayoff'
import {
  bestSaver,
  clearWords,
  debtFreeWords,
  leadWords,
  optionOf,
  OUTLOOK_NOTE,
  PLAN_WORDS,
  type MoneyPlan,
  type PlanOption,
} from './planText'

/** One figure of what the plan does this paycheck: a small label over the amount. */
function Figure({ label, cents }: { label: string; cents: number }) {
  return (
    <span className="plan-strip-figure">
      <span className="small muted">{label}</span>
      <Money cents={cents} size="lg" tone="neutral" />
    </span>
  )
}

export function PlanLead({ plan, option }: { plan: MoneyPlan; option: PlanOption }) {
  const { settings, money } = useApp()
  const name = PLAN_WORDS[option.cardPlan].label
  const compared = option.cardPlan === 'minimums' ? bestSaver(plan) : option
  const drill = cardPayoffDrill(
    compared,
    optionOf(plan, 'minimums'),
    { plan: PLAN_WORDS[compared.cardPlan].label, minimums: PLAN_WORDS.minimums.label },
    (debt) => clearWords(debt, settings.locale),
    OUTLOOK_NOTE,
  )
  return (
    <Card drill={drill} label="Your card plan" className="stack-sm payoff-lead">
      <SectionHead icon="card" title={name} />
      <span className="payoff-when">
        {/* Said only over a month: "No card debt" and "Not in 50 years" stand alone. */}
        {option.outlook.months !== 0 && option.outlook.debtFreeDate && (
          <span className="small muted">Every card clear by</span>
        )}
        <span className="payoff-date">{debtFreeWords(option, settings.locale)}</span>
      </span>
      <span className="small">{leadWords(plan, option, money)}</span>
      <span className="plan-strip" role="group" aria-label="Your plan this paycheck">
        <Figure label="Safe to spend now" cents={option.leadCents} />
        <Figure label="To cards this paycheck" cents={option.toCardsCents} />
        <Figure label="To your safety fund" cents={option.toCushionCents} />
      </span>
      <span className="small muted">{OUTLOOK_NOTE}</span>
    </Card>
  )
}
