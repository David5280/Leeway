// The Horizon itself: the owner's money from today to retirement in three
// parts that read left to right on a computer and top to bottom on a phone.
// The first two share one line and one scale, so a dollar owed and a dollar
// held look the same size. Each part shows only when there is something to
// draw in it.

import type { ReactNode } from 'react'
import { payoffMonth } from '../../../../server/src/domain/payoff'
import { freeEvenly } from '../../../../server/src/domain/retirement/freeMoney'
import { RETURN_SPREAD } from '../../../../server/src/domain/retirement/projection'
import { addDays } from '../../lib/dates'
import { WIDE } from '../Page'
import { useApp } from '../../lib/app'
import { dayLabel, monthYear } from '../../lib/format'
import { useMediaQuery } from '../../lib/useMediaQuery'
import { Money } from '../../components/design/Money'
import { Legend, type LegendEntry } from '../Legend'
import type { Moment } from '../moment'
import type { Choice, Horizon, Outcome } from '../outcome'
import { GoalsAhead } from './GoalsAhead'
import { goalMarks, monthsShown } from './goalMarks'
import { laterFan, pointAlong, usualMiddle } from './later'
import { startsWith, type DrawnStretch } from './layers'
import { usualBy } from './pace'
import { moneyScale, place, type MoneyScale } from './scale'
import { Scrubber } from './Scrubber'
import { SixWeeks, weeksAcross } from './SixWeeks'
import type { CardsHandle } from './TodayStack'
import { UntilRetirement } from './UntilRetirement'
import { UsualPace } from './UsualPace'
import { WorkAChoice } from '../WorkAChoice'

/** The height the words over and under the years take on a computer. */
const LATER_WORDS = { range: 150, usual: 70, work: 125 } as const

/** The slider steps along the years in this many places. */
const LATER_STEPS = 100

interface Props {
  horizon: Horizon
  outcome: Outcome
  stretches: DrawnStretch[]
  moment: Moment
  onMoment: (moment: Moment) => void
  onChoice: (change: Partial<Choice>) => void
}

export function Picture(props: Props) {
  const wide = useMediaQuery(WIDE)
  const { horizon, outcome, stretches } = props
  const mostHeld = Math.max(horizon.now.cashCents, ...stretches.map(startsWith))
  const scale = moneyScale(mostHeld, outcome.owedCents, wide)
  const part = { ...props, scale, wide }
  return (
    <section className="hz-picture" aria-label="Your money from today to retirement">
      <WeeksPart {...part} />
      {outcome.ahead && goalMarks(horizon, outcome).length > 0 && <GoalsPart {...part} />}
      {horizon.later && outcome.ahead && <LaterPart {...part} />}
    </section>
  )
}

type PartProps = Props & { scale: MoneyScale; wide: boolean }

/** A part's title over its drawing. */
function Part({
  name,
  title,
  hint,
  children,
}: {
  name: 'weeks' | 'goals' | 'later'
  title: string
  hint: ReactNode
  children: ReactNode
}) {
  return (
    <div className={`hz-part hz-part-${name}`}>
      <h2>{title}</h2>
      <div className="hz-hint">{hint}</div>
      <div>{children}</div>
    </div>
  )
}

/** The handle that shares today's money between the cards and fun; null with nothing to share. */
function useCardsHandle({ horizon, outcome, onChoice }: Props): CardsHandle | null {
  const { cardsRange, toCardsCents } = outcome.share
  if (cardsRange.most === cardsRange.least) return null
  const planned = outcome.planToCardsCents
  // Worth landing on: the plan's own amount, and what clears each statement still free of interest.
  const free = (horizon.ahead?.facts.debts ?? [])
    .filter((debt) => debt.startsCharging)
    .map((debt) => debt.statementCents)
  return {
    cents: toCardsCents,
    least: cardsRange.least,
    most: cardsRange.most,
    snaps: [planned, ...free],
    onChange: (cents) => onChoice({ toCardsCents: cents === planned ? null : cents }),
  }
}

function WeeksPart(props: PartProps) {
  const { horizon, stretches, scale, wide, moment, onMoment } = props
  const { settings } = useApp()
  const handle = useCardsHandle(props)
  const lastDay = Math.max(1, (stretches.at(-1)?.endDay ?? 1) - 1)
  const day = moment.part === 'weeks' ? moment.day : null
  const look = (to: number) => onMoment({ part: 'weeks', day: Math.round(to) })
  return (
    <Part
      name="weeks"
      title={stretches.length > 1 ? 'Your next paychecks' : 'Today'}
      hint={
        <>
          {handle ? 'Drag the round handle to split today’s money' : 'Move along it to see any day'}
          <Legend entries={LEGEND} />
        </>
      }
    >
      <Scrubber
        label="Day to look at"
        valueText={dayLabel(addDays(horizon.today, day ?? 0), settings.locale)}
        value={day ?? 0}
        most={lastDay}
        height={scale.height}
        valueAt={(x, width) => Math.min(lastDay, weeksAcross(width, wide, lastDay + 1).dayAt(x))}
        onChange={look}
      >
        {(width) => <SixWeeks {...props} width={width} day={day} handle={handle} />}
      </Scrubber>
    </Part>
  )
}

/** What each color above the line means after today; the stack for today names its own. */
const LEGEND: LegendEntry[] = [
  ['everyday', 'Everyday'],
  ['bills', 'Bills'],
  ['save', 'Spare'],
]

function GoalsPart(props: PartProps) {
  const { horizon, outcome, scale, moment, onMoment, onChoice } = props
  const { settings } = useApp()
  const shown = monthsShown(goalMarks(horizon, outcome))
  const month = moment.part === 'goals' ? moment.month : null
  return (
    <Part
      name="goals"
      title="Then your goals"
      hint={
        <>
          Drag one to change your order
          <UsualPace horizon={horizon} outcome={outcome} />
        </>
      }
    >
      <Scrubber
        label="Month to look at"
        valueText={monthYear(payoffMonth(horizon.today, month ?? 0)!, settings.locale)}
        value={month ?? 0}
        most={Math.floor(shown)}
        height={scale.height}
        valueAt={(x, width) => place(x, 0, width, 0, shown)}
        onChange={(to) => onMoment({ part: 'goals', month: Math.round(to) })}
      >
        {(width) => (
          <GoalsAhead
            {...props}
            width={width}
            month={month}
            onOrder={(order) => onChoice({ order })}
          />
        )}
      </Scrubber>
    </Part>
  )
}

/** The usual pace, for the years after its list is done; read only where usualBy found one. */
const usualLater = (horizon: Horizon, outcome: Outcome) => ({
  monthlyCents: horizon.ahead!.usual!.monthlyCents,
  ahead: outcome.ahead!.usual!,
})

function LaterPart({ horizon, outcome, scale, wide, moment, onMoment }: PartProps) {
  const { settings } = useApp()
  const facts = horizon.later!
  const fan = laterFan(facts, outcome.ahead!.now)
  const along = moment.part === 'later' ? moment.along : null
  const year = (month: number) => payoffMonth(horizon.today, month)!.slice(0, 4)
  // It ends level with the parts beside it, words included.
  const usual = usualBy(outcome)
  const words =
    LATER_WORDS.range + (usual ? LATER_WORDS.usual : 0) + (facts.couldStop ? LATER_WORDS.work : 0)
  const height = wide ? Math.max(170, scale.height - words) : 190
  return (
    <Part
      name="later"
      title={`Then until you’re ${facts.atAge}`}
      hint={
        <>
          If all <Money cents={freeEvenly(facts)} /> a month is invested. Drawn on its own scale.
        </>
      }
    >
      {fan === null ? (
        <p className="hz-say">Your list runs past {facts.atAge} at this pace.</p>
      ) : (
        <>
          <p className="hz-range">
            <strong>
              <Money cents={fan.at(-1)!.low} precision="compact" /> to{' '}
              <Money cents={fan.at(-1)!.high} precision="compact" />
            </strong>
            <span>
              more, in today’s dollars, at {facts.returnPercent - RETURN_SPREAD}% to{' '}
              {facts.returnPercent + RETURN_SPREAD}% a year. A range, not a promise.
            </span>
          </p>
          {usual && (
            <p className="hz-hint">
              The way you usually spend, the dashed line, it’s{' '}
              <strong>
                <Money cents={usual.low} precision="compact" /> to{' '}
                <Money cents={usual.high} precision="compact" />
              </strong>
              .
            </p>
          )}
          <Scrubber
            label="Year to look at"
            valueText={year(pointAlong(fan, along ?? 0).month)}
            value={(along ?? 0) * LATER_STEPS}
            most={LATER_STEPS}
            height={height}
            valueAt={(x, width) => place(x, 0, width, 0, LATER_STEPS)}
            onChange={(to) => onMoment({ part: 'later', along: to / LATER_STEPS })}
          >
            {(width) => (
              <UntilRetirement
                fan={fan}
                usual={usual && usualMiddle(facts, usualLater(horizon, outcome), fan)}
                scale={{ ...scale, height }}
                width={width}
                along={along}
                startLabel={monthYear(payoffMonth(horizon.today, fan[0]!.month)!, settings.locale)}
                endLabel={year(fan.at(-1)!.month)}
              />
            )}
          </Scrubber>
        </>
      )}
      {facts.couldStop && <WorkAChoice couldStop={facts.couldStop} age={facts.age} sayUncounted />}
    </Part>
  )
}
