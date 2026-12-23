// Paying off your debts leads with the answer to one question: are the cards
// going down? The answer and what is owed, then each of the last paychecks as
// two bars on one scale, what went on the cards against what was paid, then
// what would bring them down from here. Every figure is get_card_direction's.
// Tapping it opens how the amount owed adds up (lib/drills/cardDirection.ts).

import type { CSSProperties } from 'react'
import { useAction } from '../../../api/hooks'
import { Card } from '../../../components/design/Card'
import { Money } from '../../../components/design/Money'
import { SectionHead } from '../../../components/design/SectionHead'
import { useApp } from '../../../lib/app'
import { cardDirectionDrill } from '../../../lib/drills/cardDirection'
import { addDays } from '../../../../../server/src/lib/dates'
import { monthYear, periodLabel, shortDate } from '../../../lib/format'
import {
  dateWords,
  largestFlow,
  movedCents,
  roomWords,
  wayOf,
  type CardDirection as Direction,
} from './directionText'

/** The answer in a word, before how far they moved. */
const ANSWERS = { up: 'No, up', down: 'Yes, down', level: 'No, about the same' } as const

/** More owed is a problem, less is good, and no change is neither. */
const TONES = { up: 'problem', down: 'in', level: 'neutral' } as const

/** One labeled bar: what went on, or what was paid. */
function FlowBar({ label, cents, most, paid }: BarProps) {
  const style = { '--w': `${(Math.max(0, cents) / most) * 100}%` } as CSSProperties
  return (
    <div className="flow-row small">
      <span className="muted">{label}</span>
      <span className="payoff-track" aria-hidden="true">
        <span className={`payoff-fast flow-bar${paid ? ' is-paid' : ''}`} style={style} />
      </span>
      <Money cents={cents} tone="neutral" />
    </div>
  )
}

interface BarProps {
  label: string
  cents: number
  /** The largest bar's amount, which fills the track. */
  most: number
  paid?: boolean
}

/** One paycheck: its days, which way it moved the cards, and its two bars. */
function PeriodRow({ period, most }: { period: Direction['periods'][number]; most: number }) {
  const { locale } = useApp().settings
  const moved = movedCents(period)
  const way = wayOf(moved)
  return (
    <li className="stack-xs">
      <div className="row-between">
        <span>
          {period.current
            ? `Since ${shortDate(period.start, locale)}`
            : periodLabel(period.start, addDays(period.end, -1), locale)}
        </span>
        <span className="small">
          {way === 'level' ? (
            'no change'
          ) : (
            <>
              {way} <Money cents={Math.abs(moved)} tone={TONES[way]} />
            </>
          )}
        </span>
      </div>
      <FlowBar label="Put on" cents={period.chargedCents} most={most} />
      <FlowBar label="Paid" cents={period.paidCents} most={most} paid />
    </li>
  )
}

export function CardDirection() {
  const { settings, money } = useApp()
  const direction = useAction('get_card_direction').data
  // The same read as What your cards cost, so it is shared.
  const plans = useAction('plan_debt_payoff', {}, { enabled: Boolean(direction) })
  if (!direction) return null
  const { locale } = settings
  const { changeCents, owedCents, startedCents, periods, room } = direction
  const way = wayOf(changeCents)
  const debtFree = plans.data?.yourPlan?.debtFreeDate
  const dateNote = dateWords(changeCents, debtFree ? monthYear(debtFree, locale) : null)
  const most = largestFlow(periods)
  return (
    <Card
      drill={cardDirectionDrill(direction, locale)}
      below={
        <>
          <ul className="payoff-rows" aria-label="Each paycheck">
            {periods.map((period) => (
              <PeriodRow key={period.start} period={period} most={most} />
            ))}
          </ul>
          {room && (
            <div className="direction-next stack-xs">
              <b>{way === 'down' ? 'Keep it going' : 'What turns it around'}</b>
              <span>{roomWords(room, locale, money)}</span>
              {dateNote && <span className="small muted">{dateNote}</span>}
            </div>
          )}
        </>
      }
      label="Are your cards going down?"
      className="stack-sm"
    >
      <SectionHead icon="card" title="Are your cards going down?" />
      <span className="cost-lead">
        <span className="direction-answer">{ANSWERS[way]}</span>
        {way !== 'level' && <Money cents={Math.abs(changeCents)} size="xl" tone={TONES[way]} />}
      </span>
      <span className="small muted">
        You owe <Money cents={owedCents} tone="neutral" />. On{' '}
        {shortDate(periods[0]!.start, locale)} it was <Money cents={startedCents} tone="neutral" />.
      </span>
    </Card>
  )
}
