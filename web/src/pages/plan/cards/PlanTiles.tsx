// The card plans side by side: a tile for each plan that is also how it is
// picked, with what it does in one line, a bar for how long it takes against
// the slowest plan beside the month it ends the debt, and what it costs in
// interest. Every figure is read from get_money_plan, so the tiles show the
// owner's real cards and pay.

import { useApp } from '../../../lib/app'
import {
  debtFreeWords,
  fullPayNote,
  fullPayShort,
  interestWords,
  PLAN_ORDER,
  planWords,
  timeShares,
  type CardPlan,
  type MoneyPlan,
  type PlanOption,
} from './planText'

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
  const { settings, money, exact } = useApp()
  const words = planWords(option.cardPlan, plan.choice, money)
  const short = fullPayShort(plan, option)
  const classes = ['tile', 'plan-tile', chosen && 'chosen', short && 'short'].filter(Boolean)
  return (
    <button
      type="button"
      className={classes.join(' ')}
      aria-pressed={chosen}
      onClick={() => onPick(option.cardPlan)}
    >
      <span className="plan-tile-head">
        <span className="plan-tile-name">{words.label}</span>
        {chosen && <span className="badge">Your plan</span>}
      </span>
      <span className="small muted">{words.about}</span>
      <span className="plan-tile-time">
        <span className="plan-tile-bar" aria-hidden="true">
          <span style={{ width: `${Math.max(2, Math.round(share * 100))}%` }} />
        </span>
        <span className="plan-tile-date">{debtFreeWords(option, settings.locale)}</span>
      </span>
      <span className="small">{interestWords(option, money)}</span>
      {short && <span className="small plan-tile-warn">{fullPayNote(plan, option, exact)}</span>}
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
