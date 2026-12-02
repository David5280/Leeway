// The paycheck split's drill-down: the paycheck less each job's share, then
// every step with how far it has got since payday. Pure, like every drill in
// lib/drills.

import { SUGGESTIONS_ONLY } from '../../pages/plan/payday/playbookText'
import {
  isOver,
  JOB_WORDS,
  jobTotals,
  lineReason,
  progressWords,
  type TrackedLine,
  type TrackedSplit,
} from '../../pages/plan/payday/splitText'
import type { DrillDown, DrillItem, MathTerm } from '../drill'
import type { MoneyTone } from '../money'

type Dates = (iso: string) => string
type Money = (cents: number) => string

/** Green once done, amber when everyday spending ran past its limit. */
function stepTone(line: TrackedLine): MoneyTone {
  if (line.done) return 'in'
  return isOver(line) ? 'warn' : 'neutral'
}

/** One line of the split: its name, how far it has got, and why. */
function stepRow(line: TrackedLine, index: number, money: Money, date: Dates): DrillItem {
  return {
    key: `${line.kind}-${index}`,
    label: line.label,
    detail: `${progressWords(line, money)}. ${lineReason(line, date)}`,
    value: { cents: line.amountCents, tone: stepTone(line) },
  }
}

/** Every dollar of the paycheck given a job, and how far each step has got. */
export function splitDrill(split: TrackedSplit, money: Money, date: Dates): DrillDown {
  const terms: MathTerm[] = [
    { label: 'Paycheck', value: { cents: split.paycheckCents, tone: 'in' } },
    ...jobTotals(split).map((total): MathTerm => ({
      label: JOB_WORDS[total.job].toLowerCase(),
      value: { cents: total.cents },
      op: 'minus',
    })),
  ]
  const short = split.shortCents > 0
  return {
    title: "Every dollar's job",
    subtitle: `${date(split.periodStart)} until payday ${date(split.nextPayday)}. ${SUGGESTIONS_ONLY}`,
    figure: { cents: split.paycheckCents, tone: 'in' },
    math: {
      terms,
      result: short
        ? { label: 'Short by', value: { cents: split.shortCents, tone: 'warn' } }
        : { label: 'Left without a job', value: { cents: 0 } },
      note: 'Bills, card minimums and everyday spending come first. Then what your budget sets aside, a one month emergency cushion, extra on the highest rate debt, the rest of the emergency fund and your goals. Whatever is left goes to savings. The amounts are kept as they stood on payday, so they hold still while you follow them.',
    },
    items: {
      title: 'Step by step',
      rows: split.lines.map((line, index) => stepRow(line, index, money, date)),
    },
  }
}
