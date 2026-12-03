// The card plans side by side: a strip of what the chosen plan does with this
// paycheck, a tile for each plan that is also how it is picked, and when each
// card is paid off under the chosen one. Every figure is read from
// get_money_plan, so the tiles show the owner's real cards and pay.

import { Money } from '../../../components/design/Money'
import { useApp } from '../../../lib/app'
import { monthYear } from '../../../lib/format'
import {
  debtFreeWords,
  fullPayNote,
  fullPayShort,
  outlookWords,
  PLAN_ORDER,
  PLAN_WORDS,
  timeShares,
  type CardPlan,
  type MoneyPlan,
  type PlanOption,
} from './planText'

/** One figure of the strip: a small label over a large amount. */
function StripFigure({
  label,
  cents,
  good = false,
}: {
  label: string
  cents: number
  good?: boolean
}) {
  return (
    <div className="plan-strip-figure">
      <span className="small muted">{label}</span>
      <Money cents={cents} size="lg" tone={good ? 'in' : undefined} />
    </div>
  )
}

/** What the chosen plan does now: what is safe to spend, and where this paycheck goes. */
export function PlanStrip({ option }: { option: PlanOption }) {
  return (
    <div className="plan-strip" aria-label="Your plan this paycheck" role="group">
      <StripFigure label="Safe to spend now" cents={option.leadCents} />
      <StripFigure label="To cards this paycheck" cents={option.toCardsCents} />
      <StripFigure label="To your cushion" cents={option.toCushionCents} />
      <StripFigure label="Interest saved" cents={option.outlook.interestSavedCents} good />
    </div>
  )
}

/** One plan's tile: what it does, when it ends the debt and what it costs, as a button that picks it. */
function PlanTile({
  plan,
  option,
  share,
  chosen,
  onPick,
}: {
  plan: MoneyPlan
  option: PlanOption
  /** How long it takes against the slowest plan, 0 to 1. */
  share: number
  chosen: boolean
  onPick: (cardPlan: CardPlan) => void
}) {
  const { settings, money } = useApp()
  const words = PLAN_WORDS[option.cardPlan]
  const short = fullPayShort(plan, option)
  const classes = ['tile', 'plan-tile', chosen && 'chosen', short && 'short'].filter(Boolean)
  return (
    <button
      type="button"
      className={classes.join(' ')}
      aria-pressed={chosen}
      onClick={() => onPick(option.cardPlan)}
    >
      <span className="plan-tile-name">{words.label}</span>
      <span className="small muted">{words.about}</span>
      <span className="plan-tile-date">{debtFreeWords(option, settings.locale)}</span>
      <span className="small">{outlookWords(option, money)}</span>
      <span className="plan-tile-bar" aria-hidden="true">
        <span style={{ width: `${Math.round(share * 100)}%` }} />
      </span>
      <span className="small">
        <Money cents={option.toCardsCents} /> to cards this paycheck
      </span>
      {short && <span className="small plan-tile-warn">{fullPayNote(plan, option, money)}</span>}
    </button>
  )
}

/** The three plans, the chosen one marked. */
export function PlanTiles({
  plan,
  chosen,
  onPick,
}: {
  plan: MoneyPlan
  chosen: CardPlan
  onPick: (cardPlan: CardPlan) => void
}) {
  const shares = timeShares(plan.options)
  const byPlan = new Map(plan.options.map((option) => [option.cardPlan, option]))
  return (
    <div className="plan-tiles" role="group" aria-label="How to pay your cards">
      {PLAN_ORDER.map((cardPlan) => (
        <PlanTile
          key={cardPlan}
          plan={plan}
          option={byPlan.get(cardPlan)!}
          share={shares.get(cardPlan)!}
          chosen={cardPlan === chosen}
          onPick={onPick}
        />
      ))}
    </div>
  )
}

/** Each card under the chosen plan, in the order it is paid off. */
export function CardList({ option }: { option: PlanOption }) {
  const { locale } = useApp().settings
  const { debts } = option.outlook
  if (debts.length === 0) return null
  return (
    <ul className="plan-cards" aria-label={`Your cards under ${PLAN_WORDS[option.cardPlan].label}`}>
      {debts.map((debt) => (
        <li key={debt.id} className="plan-card-row">
          <span className="plan-card-name">{debt.name}</span>
          <span className="small muted">
            {debt.paidOffDate ? `Paid off ${monthYear(debt.paidOffDate, locale)}` : 'Not paid off'}
          </span>
          <span className="small num">
            <Money cents={debt.interestCents} /> interest
          </span>
        </li>
      ))}
    </ul>
  )
}
