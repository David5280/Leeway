// How the debts stand in the month looked at: what is owed then, and which
// one is gone or goes next.

import { listed } from '../../../../server/src/lib/words'
import { useDoneDate } from '../picture/GoalsAhead'
import { Figure, Standing } from '../Standing'
import { owedAfter, type DebtsAhead } from './payoff'

export function DebtsReadout({
  today,
  now,
  month,
}: {
  today: string
  now: DebtsAhead
  month: number
}) {
  const doneDate = useDoneDate(today)
  const owedCents = owedAfter(now, month)
  const note = <MonthNote now={now} month={month} doneDate={doneDate} />
  if (month === 0) {
    return (
      <Standing title="Today" note={note}>
        <Figure name="You owe" cents={owedCents} tone="hz-tone-owe" />
        <Figure name="Paid a month" cents={now.monthlyCents} />
        <Figure name="Interest to come" cents={now.totalInterestCents} />
      </Standing>
    )
  }
  return (
    <Standing title={doneDate(month)} note={note}>
      <Figure name="Still owed" cents={owedCents} tone="hz-tone-owe" />
      <Figure name="Down by" cents={owedAfter(now, 0) - owedCents} tone="hz-tone-save" />
    </Standing>
  )
}

/** The debts gone by a month, and the next one to go. */
function MonthNote({
  now: { debts, target },
  month,
  doneDate,
}: {
  now: DebtsAhead
  month: number
  doneDate: (month: number | null) => string
}) {
  const isGone = (months: number | null) => months !== null && months <= month && month > 0
  const gone = debts.filter((debt) => isGone(debt.months))
  const next = debts.find((debt) => !isGone(debt.months))
  if (!next) return 'Everything is paid off. What you paid here each month is free again.'
  const goes =
    next.months === null
      ? `${next.name} is never paid off at this pace.`
      : `${next.name} is ${gone.length > 0 ? 'next' : 'the first to go'}, ${
          next.months === 0 ? 'today' : `in ${doneDate(next.months)}`
        }.`
  if (month === 0 && target) {
    // Usually the very one that is gone first, so it is not named twice.
    const same = target.id === next.id && next.months !== null
    const ends = same ? `It is gone in ${doneDate(next.months)}.` : goes
    return `Extra goes to ${target.name} first. ${ends}`
  }
  if (gone.length === 0) return goes
  return `${listed(gone.map((debt) => debt.name))} ${gone.length > 1 ? 'are' : 'is'} gone. ${goes}`
}
