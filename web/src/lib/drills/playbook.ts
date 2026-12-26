// The payday playbook's drill-downs: the last paycheck's leftover, category
// by category; the leftover shared out over the ideas for it; and the new
// paycheck's plan, line by line. Pure, like every drill in lib/drills.

import type { CloseOut, LeftoverSuggestion, PaycheckPlan, PlanLine } from '../../api/client'
import {
  ideaReason,
  leftoverLabel,
  leftoverTone,
  LINE_WORDS,
  SUGGESTIONS_ONLY,
} from '../../pages/plan/payday/playbookText'
import type { DrillDown, DrillItem, MathTerm } from '../drill'
import { paths } from '../../routes'

type Dates = (iso: string) => string
type Money = (cents: number) => string

/** What a close-out counts, by what it is measured against. */
const CLOSE_OUT_WORDS: Record<CloseOut['by'], { first: string; note: string; items: string }> = {
  plan: {
    first: 'Its plan left to spend',
    note: 'Counts every category but bills, which the plan paid on their own. Moves between your own accounts never count.',
    items: 'Where it went',
  },
  budget: {
    first: 'Budgeted',
    note: 'Counts everyday budgets, like groceries and dining. Bills belong to the new paycheck, and moves between your own accounts never count.',
    items: 'Budget by budget',
  },
}

/** One category: what a plan's money went to, or what was left of its own budget. */
function closeOutItem(row: CloseOut['categories'][number], money: Money): DrillItem {
  const { categoryId, name, spentCents, budgetCents, leftCents } = row
  const item = {
    key: categoryId ?? 'unsorted',
    label: name,
    to: categoryId === null ? undefined : paths.category(categoryId),
  }
  if (budgetCents === null || leftCents === null) return { ...item, value: { cents: spentCents } }
  return {
    ...item,
    detail: `Spent ${money(spentCents)} of ${money(budgetCents)}`,
    value: { cents: leftCents, tone: leftCents < 0 ? 'warn' : 'neutral' },
  }
}

/** What was left of the last paycheck's plan, or of the everyday budgets, and where it went. */
export function closeOutDrill(closeOut: CloseOut, period: string, money: Money): DrillDown {
  const label = leftoverLabel(closeOut)
  const words = CLOSE_OUT_WORDS[closeOut.by]
  const cents = Math.abs(closeOut.leftoverCents)
  return {
    title: 'Last paycheck',
    subtitle: period,
    figure: { cents, tone: leftoverTone(closeOut.leftoverCents) },
    math: {
      terms: [
        { label: words.first, value: { cents: closeOut.budgetedCents } },
        { label: 'spent', value: { cents: closeOut.spentCents }, op: 'minus' },
      ],
      result: { label, value: { cents } },
      note: words.note,
    },
    items: {
      title: words.items,
      rows: closeOut.categories.map((row) => closeOutItem(row, money)),
    },
  }
}

/** The leftover, less each idea's share, in the order they are offered. */
export function suggestionsDrill(
  suggestions: LeftoverSuggestion[],
  leftoverCents: number,
  date: Dates,
): DrillDown {
  const given = suggestions.reduce((sum, one) => sum + one.amountCents, 0)
  const terms: MathTerm[] = [
    { label: 'Left over', value: { cents: leftoverCents, tone: 'in' } },
    ...suggestions.map((one): MathTerm => ({
      label: one.label,
      value: { cents: one.amountCents },
      op: 'minus',
    })),
  ]
  return {
    title: 'Ideas for what was left',
    subtitle: SUGGESTIONS_ONLY,
    figure: { cents: leftoverCents, tone: 'in' },
    math: {
      terms,
      result: { label: 'Still free', value: { cents: Math.max(0, leftoverCents - given) } },
      note: 'In the order your money plan pays: a card at 6% or more comes before the emergency fund, unless you pay only minimums.',
    },
    items: {
      title: 'Why each one',
      rows: suggestions.map((one, index) => ({
        key: `${one.kind}-${index}`,
        label: one.label,
        detail: ideaReason(one, date),
        value: { cents: one.amountCents },
      })),
    },
  }
}

/** The paycheck less what is spoken for; while pay is unknown, the same math with the gaps named. */
function planMath(plan: PaycheckPlan): DrillDown['math'] {
  const note =
    'Counts every bill due this pay period, paid or not, so the figure holds still as they clear.'
  const spokenFor: MathTerm[] = [
    { label: 'bills this pay period', value: { cents: plan.billsCents }, op: 'minus' },
    { label: 'set aside', value: { cents: plan.setAsideCents }, op: 'minus' },
  ]
  if (plan.paycheckCents === null) {
    return {
      terms: [{ label: 'Paycheck', value: { text: 'not added yet' } }, ...spokenFor],
      result: { label: 'Left for everyday spending', value: { text: 'not known yet' } },
      note: `${note} Add your pay to see what each paycheck leaves. Until then, the figure is what is safe to spend now.`,
    }
  }
  const left = plan.everydayCents ?? 0
  return {
    terms: [{ label: 'Paycheck', value: { cents: plan.paycheckCents, tone: 'in' } }, ...spokenFor],
    result: {
      label: 'Left for everyday spending',
      value: { cents: left, tone: left < 0 ? 'warn' : 'neutral' },
    },
    note,
  }
}

/** When a bill is due, and whether it is paid or overdue. */
function dueWords(line: PlanLine, day: string): string {
  if (line.paid) return `paid, due ${day}`
  return line.overdue ? 'overdue' : `due ${day}`
}

/** One line of the plan: its name, what kind it is and, for a bill, when it is due. */
function lineRow(line: PlanLine, index: number, date: Dates): DrillItem {
  const due = line.dueDate && dueWords(line, date(line.dueDate))
  return {
    key: `${line.kind}-${index}`,
    label: line.name,
    detail: [LINE_WORDS[line.kind], due].filter(Boolean).join(', '),
    value: { cents: line.amountCents, tone: line.overdue ? 'warn' : 'neutral' },
  }
}

/** The new paycheck's plan: what it covers this pay period, and what is left. */
export function planDrill(plan: PaycheckPlan, date: Dates): DrillDown {
  const math = planMath(plan)
  return {
    title: 'This paycheck',
    subtitle: `${date(plan.periodStart)} until payday ${date(plan.nextPayday)}. ${SUGGESTIONS_ONLY}`,
    // Without pay the math has no total, so the figure is safe to spend, as the card's is.
    figure: plan.paycheckCents === null ? { cents: plan.safeToSpendCents } : math.result.value,
    math,
    items:
      plan.lines.length > 0
        ? { title: 'What it covers', rows: plan.lines.map((line, i) => lineRow(line, i, date)) }
        : undefined,
  }
}
