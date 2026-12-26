// How this paycheck stands, or the one job of it that was pressed.

import { useApp } from '../../lib/app'
import { periodLabel, shortDate } from '../../lib/format'
import { addDays } from '../../lib/dates'
import {
  CHECKS_OFF,
  isKept,
  isLimit,
  isOver,
  lineReason,
  moneyToPlan,
  type TrackedLine,
  type TrackedSplit,
} from '../../pages/plan/payday/splitText'
import { Figure, Standing } from '../Standing'
import { paycheckStanding, toGo } from './paycheck'

export function PaycheckReadout({
  split,
  line,
}: {
  split: TrackedSplit
  /** The job pressed; null for the whole paycheck. */
  line: TrackedLine | null
}) {
  const text = useApp()
  const { locale } = text.settings
  if (line) {
    const note = lineReason(line, (iso) => shortDate(iso, locale), text)
    return (
      <Standing title={line.label} note={note}>
        <JobFigures line={line} />
      </Standing>
    )
  }
  const { sentCents, leftToSpendCents } = paycheckStanding(split)
  return (
    <Standing
      title={`This paycheck, ${periodLabel(split.periodStart, addDays(split.nextPayday, -1), locale)}`}
      note={CHECKS_OFF}
    >
      <Figure name="To plan with" cents={moneyToPlan(split)} />
      <Figure name="Sent so far" cents={sentCents} tone="hz-tone-save" />
      <Figure name="Left to spend" cents={leftToSpendCents} tone="hz-tone-fun" />
    </Standing>
  )
}

function JobFigures({ line }: { line: TrackedLine }) {
  if (isKept(line)) return <Figure name="Stays in checking" cents={line.amountCents} />
  const limit = isLimit(line)
  return (
    <>
      <Figure name="Planned" cents={line.amountCents} />
      <Figure name={limit ? 'Spent so far' : 'Sent so far'} cents={line.doneCents} />
      {isOver(line) ? (
        <Figure name="Past it" cents={line.doneCents - line.amountCents} tone="hz-tone-owe" />
      ) : (
        <Figure name={limit ? 'Left' : 'To go'} cents={toGo(line)} />
      )}
    </>
  )
}
