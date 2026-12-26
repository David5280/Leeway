// The three ways to pay the cards as lines racing to nothing owed: the
// owner's own in color, the one looked at beside it. Looking changes nothing;
// one press makes another the plan, with what that costs or saves said first.

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useUpdateSettings } from '../../api/settings'
import { Money } from '../../components/design/Money'
import { ErrorNote } from '../../components/ui'
import { useApp } from '../../lib/app'
import { useWidth } from '../../lib/useWidth'
import { chartSpan, chartTop, spanWords } from '../../pages/plan/cards/planChart'
import {
  debtFreeWords,
  fullPayNote,
  fullPayShort,
  optionOf,
  OUTLOOK_NOTE,
  PLAN_NAMES,
  PLAN_ORDER,
  type CardPlan,
  type MoneyPlan,
  type PlanOption,
} from '../../pages/plan/cards/planText'
import { paths } from '../../routes'
import { areaPath, linePath, place } from '../picture/scale'

const HEIGHT = 230
/** Under the line, for how far ahead it reaches; over it, so the start is not cut. */
const BELOW = 24
const ABOVE = 24

export function DebtPlans({ plan }: { plan: MoneyPlan }) {
  const { settings } = useApp()
  const chosen = settings.savingsPlan.cardPlan
  const [shown, setShown] = useState<CardPlan>(chosen)
  const update = useUpdateSettings()
  const option = optionOf(plan, shown)
  return (
    <section className="hz-part" aria-labelledby="debt-plans">
      <h2 id="debt-plans">Three ways to pay your cards</h2>
      <p className="hz-hint">What you owe, month by month, until it is gone.</p>
      <Lines plan={plan} chosen={chosen} shown={shown} />
      <ul className="hz-plans">
        {PLAN_ORDER.map((cardPlan) => (
          <li key={cardPlan}>
            <PlanButton
              option={optionOf(plan, cardPlan)}
              yours={cardPlan === chosen}
              pressed={cardPlan === shown}
              onPress={() => setShown(cardPlan)}
            />
          </li>
        ))}
      </ul>
      <div aria-live="polite">
        {shown !== chosen && (
          <Switch
            option={option}
            yours={optionOf(plan, chosen)}
            onSwitch={() => update.mutate({ savingsPlan: { cardPlan: shown } })}
          />
        )}
      </div>
      <ErrorNote error={update.error} />
      <p className="hz-hint">{OUTLOOK_NOTE}</p>
      <Link to={paths.cardPayoff()} className="hz-link">
        Aim for a month, or see each card and loan
      </Link>
    </section>
  )
}

function Lines({ plan, chosen, shown }: { plan: MoneyPlan; chosen: CardPlan; shown: CardPlan }) {
  const [measure, width] = useWidth<HTMLDivElement>(360)
  const baseline = HEIGHT - BELOW
  const span = chartSpan(plan)
  const top = chartTop(plan)
  const pointsOf = ({ outlook }: PlanOption) =>
    outlook.owedByMonth.map((cents, month): [number, number] => [
      place(month, 0, span, 0, width),
      baseline - (cents / top) * (baseline - ABOVE),
    ])
  // The others first, so the one looked at and the owner's own are drawn over them.
  const rank = (cardPlan: CardPlan) => (cardPlan === chosen ? 2 : Number(cardPlan === shown))
  const toneOf = ['hz-dimmed hz-other', 'hz-other', 'hz-owe']
  const drawn = [...PLAN_ORDER].sort((a, b) => rank(a) - rank(b))
  const yours = pointsOf(optionOf(plan, chosen))
  return (
    <div ref={measure}>
      <svg width="100%" height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} aria-hidden="true">
        <path
          className="hz-owe hz-debt"
          d={areaPath(
            yours,
            yours.map(([x]) => [x, baseline]),
          )}
        />
        {drawn.map((cardPlan) => {
          const points = pointsOf(optionOf(plan, cardPlan))
          const [endX, endY] = points.at(-1)!
          return (
            <g key={cardPlan} className={toneOf[rank(cardPlan)]}>
              <path className="hz-debt-edge" d={linePath(points)} />
              <circle cx={endX} cy={endY} r={5} className="hz-fill" />
            </g>
          )
        })}
        <line x1={0} x2={width} y1={baseline} y2={baseline} className="hz-baseline" />
        <text x={0} y={14} className="hz-strong">
          <Money as="tspan" cents={top} /> owed now
        </text>
        <text x={width} y={HEIGHT - 6} textAnchor="end">
          {spanWords(span)}
        </text>
      </svg>
    </div>
  )
}

function PlanButton({
  option,
  yours,
  pressed,
  onPress,
}: {
  option: PlanOption
  yours: boolean
  pressed: boolean
  onPress: () => void
}) {
  const { settings } = useApp()
  return (
    <button type="button" className="hz-job" aria-pressed={pressed} onClick={onPress}>
      <span className="hz-job-name">
        {PLAN_NAMES[option.cardPlan]} {yours && <em>Your plan</em>}
      </span>
      <span className="hz-job-state">
        <strong>{debtFreeWords(option, settings.locale)}</strong>{' '}
        <small>
          <Money cents={option.outlook.totalInterestCents} /> of interest
        </small>
      </span>
    </button>
  )
}

/** What another plan would change, and the press that makes it the owner's. */
function Switch({
  option,
  yours,
  onSwitch,
}: {
  option: PlanOption
  yours: PlanOption
  onSwitch: () => void
}) {
  const { exact } = useApp()
  const more = option.outlook.totalInterestCents - yours.outlook.totalInterestCents
  const today = option.toCardsCents - yours.toCardsCents
  return (
    <div className="hz-switch">
      <p>
        Against your plan, it costs{' '}
        <strong className={more > 0 ? 'hz-tone-owe' : 'hz-tone-save'}>
          <Money cents={Math.abs(more)} /> {more > 0 ? 'more' : 'less'}
        </strong>{' '}
        in interest and sends <Money cents={Math.abs(today)} /> {today > 0 ? 'more' : 'less'} to
        your cards from this paycheck. {fullPayShort(option) && fullPayNote(option, exact)}
      </p>
      <button type="button" className="hz-button" onClick={onSwitch}>
        Make this my plan
      </button>
    </div>
  )
}
