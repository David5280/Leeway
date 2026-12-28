// Spending's one answer: what can still be spent and until when, or how far
// past the plan it is, then the one thing worth doing about it.

import { Link } from 'react-router-dom'
import type { LimitBy } from '../../../../server/src/domain/spendingLimit'
import type { Budget } from '../../api/client'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { dayLabel, periodWord } from '../../lib/format'
import { LIMIT_WORDS } from '../../lib/spendingLimit'
import { paths } from '../../routes'
import type { Horizon } from '../outcome'
import { runningHigh, type CategoryRow, type Easing, type SpendingStretch } from './view'
import { Answer } from '../PageAnswer'

interface Props {
  spendable: NonNullable<Budget['spendable']>
  /** The stretch running now. */
  running: SpendingStretch
  /** What it is held to. */
  by: LimitBy | null
  /** What it went to, beside usual. */
  rows: CategoryRow[]
  /** Where to spend less to end inside it; null when nothing needs to give. */
  easing: Easing | null
  /** For what a dollar not spent is worth; undefined until it is read. */
  horizon: Horizon | undefined
}

export function SpendingHeadline({
  spendable,
  ...rest
}: Omit<Props, 'spendable'> & { spendable: Budget['spendable'] }) {
  const { running } = rest
  if (!spendable || spendable.limitedBy === 'none') return <NothingPlanned running={running} />
  const props = { ...rest, spendable }
  if (running.limitCents !== null && running.spentCents > running.limitCents) {
    return <PastPlan {...props} pastCents={running.spentCents - running.limitCents} />
  }
  return <Left {...props} />
}

function NothingPlanned({ running }: { running: SpendingStretch }) {
  const { settings } = useApp()
  return (
    <Answer
      title={
        <>
          You’ve spent <Money cents={running.spentCents} /> this {periodWord(settings.period.kind)}
        </>
      }
    >
      <Link to={paths.plan()}>Plan your paycheck</Link> to see how much is yours to spend.
    </Answer>
  )
}

/** Past the line: how far, what did it, and what waiting is worth. */
function PastPlan({ spendable, by, rows, horizon, pastCents }: Props & { pastCents: number }) {
  const { settings } = useApp()
  const high = runningHigh(rows)
  return (
    <Answer
      title={
        <>
          You’re{' '}
          <span className="hz-tone-owe">
            <Money cents={pastCents} /> past
          </span>{' '}
          {by === 'plan'
            ? 'this paycheck’s plan'
            : `this ${periodWord(settings.period.kind)}’s budgets`}
        </>
      }
    >
      {high && (
        <>
          {high.name} ran <Extra row={high} />.{' '}
        </>
      )}
      What can wait until {dayLabel(spendable.payday, settings.locale)} is worth waiting for.
      <WaitingIsWorth horizon={horizon} />
    </Answer>
  )
}

/** Room left: how much, until when, a day, and what keeps the pace inside it. */
function Left({ spendable, running, by, rows, easing }: Props) {
  const { settings } = useApp()
  const payday = dayLabel(spendable.payday, settings.locale)
  const high = runningHigh(rows)
  if (spendable.leadCents === 0) {
    return (
      <Answer title={<>Hold off on spending until {payday}</>}>
        {spendable.note ?? 'What is in checking is spoken for until then.'}
      </Answer>
    )
  }
  return (
    <Answer
      title={
        <>
          You can spend{' '}
          <span className="hz-tone-fun">
            <Money cents={spendable.leadCents} />
          </span>{' '}
          before {payday}
        </>
      }
    >
      That is{' '}
      <strong>
        <Money cents={spendable.perDayCents} /> a day
      </strong>
      . <Landing running={running} by={by} />{' '}
      {easing ? (
        <EaseOff {...easing} />
      ) : (
        high && (
          <>
            {high.name} is running <Extra row={high} />.
          </>
        )
      )}
    </Answer>
  )
}

/** The one place that would bring the pace back inside, or how far it gets. */
const EaseOff = ({ name, usualCents, days, lessCents, stillPastCents }: Easing) => (
  <>
    {name} usually takes about <Money cents={usualCents} /> over the {days}{' '}
    {days === 1 ? 'day' : 'days'} left, so{' '}
    {stillPastCents > 0 ? (
      <>
        going without it would still leave you <Money cents={stillPastCents} /> past.
      </>
    ) : (
      <>
        spending{' '}
        <strong>
          <Money cents={lessCents} /> less
        </strong>{' '}
        there keeps you inside.
      </>
    )}
  </>
)

const Extra = ({ row }: { row: CategoryRow }) => (
  <>
    <Money cents={row.extraCents} /> above usual
  </>
)

/** Where the last weeks' pace ends the stretch. */
function Landing({ running: { limitCents, projectedCents }, by }: Pick<Props, 'running' | 'by'>) {
  if (!by || limitCents === null || projectedCents === null) return null
  const over = projectedCents - limitCents
  return over > 0 ? (
    <>
      At your recent pace you’d end{' '}
      <strong className="hz-tone-owe">
        <Money cents={over} /> past
      </strong>{' '}
      {LIMIT_WORDS[by].yours}.
    </>
  ) : (
    <>
      At your recent pace you’d end with <Money cents={-over} /> to spare.
    </>
  )
}

/** The example amount a dollar not spent is worked out on. */
const EXAMPLE_CENTS = 10_000

/** What $100 not spent saves in a year where it does the most good. */
function WaitingIsWorth({ horizon }: { horizon: Horizon | undefined }) {
  const best = horizon?.nextDollar.uses[0]
  if (!best || best.percent <= 0) return null
  const earns = best.kind === 'savings' || best.kind === 'invest'
  return (
    <>
      {' '}
      Each <Money cents={EXAMPLE_CENTS} /> you hold off on {earns ? 'earns' : 'saves'} about{' '}
      <Money cents={(EXAMPLE_CENTS * best.percent) / 100} /> a year{earns ? '' : ' in interest'}.
    </>
  )
}
