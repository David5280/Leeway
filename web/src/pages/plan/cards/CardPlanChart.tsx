// How to pay your cards, drawn: pick a plan to see it, and the paycheck bar
// slides to show where this paycheck's money goes under it, then the cards'
// balance draws month by month down to the day they are paid off, the area
// under it shaded for the balance that charges interest. The motion is the
// explanation: money moving between jobs, and a balance falling over time.
// Looking at a plan changes nothing; "Make this my plan" saves it.
// Every figure comes from get_money_plan (planChart.ts reads it).

import { useState } from 'react'
import { Money } from '../../../components/design/Money'
import { Segmented } from '../../../components/ui'
import { useApp } from '../../../lib/app'
import {
  areaPath,
  balancePoints,
  CHART,
  chartSpan,
  chartTop,
  endLabel,
  lineEndWords,
  linePath,
  paycheckParts,
  spanWords,
} from './planChart'
import {
  debtFreeWords,
  fullPayNote,
  fullPayShort,
  optionOf,
  PLAN_NAMES,
  PLAN_ORDER,
  planWords,
  type CardPlan,
  type MoneyPlan,
  type PlanOption,
} from './planText'

const PLAN_CHOICES = PLAN_ORDER.map((value) => ({ value, label: PLAN_NAMES[value] }))

/**
 * This paycheck, and the cash already in checking when it landed, as one bar: the cards, the
 * safety fund, bills, spending and other savings, sliding as the plan changes.
 */
function PaycheckBar({ plan, option }: { plan: MoneyPlan; option: PlanOption }) {
  const { cardsCents, cushionCents, billsCents, spendingCents, savingCents } = paycheckParts(
    plan,
    option,
  )
  // A card payment is written to the cent; the rest are plans, in whole units (lib/money.ts).
  const parts = [
    { key: 'cards', job: 'debt', label: 'To cards', cents: cardsCents, precision: 'cents' },
    { key: 'fund', job: 'saving', label: 'To your safety fund', cents: cushionCents },
    { key: 'bills', job: 'bills', label: 'Bills', cents: billsCents },
    { key: 'spending', job: 'spending', label: 'Yours to spend', cents: spendingCents },
    // Rarely there: only once the cards and the fund have what they need.
    ...(savingCents > 0
      ? [{ key: 'goals', job: 'saving', label: 'Goals and savings', cents: savingCents } as const]
      : []),
  ] as const
  return (
    <div className="stack-xs">
      <span className="small muted">
        This paycheck, <Money cents={plan.paycheckCents} tone="neutral" />
        {plan.carriedCents > 0 && (
          <>
            , and <Money cents={plan.carriedCents} tone="neutral" /> already in checking
          </>
        )}
      </span>
      <div className="plan-bar" aria-hidden="true">
        {parts.map((part) => (
          <span
            key={part.key}
            className={`plan-bar-part job-${part.job}`}
            style={{ flexGrow: part.cents }}
          />
        ))}
      </div>
      <ul className="plan-bar-key small">
        {parts.map((part) => (
          <li key={part.key} className={`job-${part.job}`}>
            <span className="plan-bar-swatch" aria-hidden="true" />
            {part.label}{' '}
            <Money
              cents={part.cents}
              tone="neutral"
              precision={'precision' in part ? part.precision : 'whole'}
            />
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * The cards' balance under the plan, drawn from now to the end of the chart.
 * Keyed by plan where it is used, so each pick draws its line afresh.
 */
function BalanceChart({ plan, option }: { plan: MoneyPlan; option: PlanOption }) {
  const { money, settings } = useApp()
  const points = balancePoints(plan, option)
  const end = endLabel(points)
  const [endX, endY] = points.at(-1)!
  const ending = lineEndWords(option, money)
  return (
    <figure className="plan-chart">
      <figcaption className="small muted">
        What your cards owe, from <Money cents={chartTop(plan)} tone="neutral" precision="cents" />{' '}
        now
      </figcaption>
      <svg
        viewBox={`0 -4 ${CHART.width} ${CHART.height + 8}`}
        role="img"
        aria-label={`${ending}. ${debtFreeWords(option, settings.locale)}.`}
      >
        <line
          className="plan-chart-base"
          x1={0}
          y1={CHART.height}
          x2={CHART.width}
          y2={CHART.height}
        />
        <path className="plan-chart-area" d={areaPath(points)} />
        <path className="plan-chart-line" d={linePath(points)} pathLength={1} />
        <circle className="plan-chart-end" cx={endX} cy={endY} r={4.5} />
        <text className="plan-chart-label" x={end.x} y={end.y} textAnchor={end.anchor}>
          {ending}
        </text>
      </svg>
      <div className="plan-chart-axis small muted" aria-hidden="true">
        <span>Now</span>
        <span>{spanWords(chartSpan(plan))}</span>
      </div>
    </figure>
  )
}

/** The plan in a line, and either that it is the owner's or the button that makes it so. */
function PlanChoice({
  plan,
  option,
  chosen,
  onPick,
}: {
  plan: MoneyPlan
  option: PlanOption
  chosen: boolean
  onPick: (cardPlan: CardPlan) => void
}) {
  const { money } = useApp()
  const { about } = planWords(option.cardPlan, plan.choice, money)
  return (
    <div className="plan-choice">
      <span className="small muted">{about}</span>
      {chosen ? (
        <span className="badge">Your plan</span>
      ) : (
        <button type="button" className="btn primary small" onClick={() => onPick(option.cardPlan)}>
          Make this my plan
        </button>
      )}
    </div>
  )
}

/** The three card plans, one at a time: where this paycheck goes and how the balance falls. */
export function CardPlanChart({
  plan,
  chosen,
  onPick,
}: {
  plan: MoneyPlan
  chosen: CardPlan
  onPick: (cardPlan: CardPlan) => void
}) {
  const { settings, exact } = useApp()
  const [shown, setShown] = useState<CardPlan>(chosen)
  const option = optionOf(plan, shown)
  return (
    <div className="stack-sm">
      <Segmented
        label="How to pay your cards"
        value={shown}
        options={PLAN_CHOICES}
        onChange={setShown}
      />
      <PlanChoice plan={plan} option={option} chosen={shown === chosen} onPick={onPick} />
      <PaycheckBar plan={plan} option={option} />
      {/* With nothing to pay down there is no line to draw, only "No card debt" below. */}
      {option.outlook.months !== 0 && <BalanceChart key={shown} plan={plan} option={option} />}
      <dl className="plan-figures">
        <div>
          <dt className="small muted">When</dt>
          <dd>{debtFreeWords(option, settings.locale)}</dd>
        </div>
        <div>
          <dt className="small muted">Interest in all</dt>
          <dd>
            <Money cents={option.outlook.totalInterestCents} tone="neutral" />
          </dd>
        </div>
      </dl>
      {fullPayShort(option) && (
        <span className="small plan-warn">{fullPayNote(option, exact)}</span>
      )}
    </div>
  )
}
