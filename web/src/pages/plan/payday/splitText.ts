// Plain words for the paycheck split (playbook/split.ts on the server), kept
// apart from the card so they can be tested alone: the job each dollar has,
// how far each step has got since payday, how many steps are done, and how
// each card plan pays the cards.

import type { Playbook } from '../../../api/client'
import type { MoneyText, Precision } from '../../../lib/money'
import { PLAN_NAMES, PLAN_ORDER } from '../cards/planText'

export type TrackedSplit = NonNullable<Playbook['split']>
export type TrackedLine = TrackedSplit['lines'][number]
export type CardPlan = TrackedSplit['cardPlan']

type Money = (cents: number) => string
type Dates = (iso: string) => string

/** The jobs a dollar can have, in the order the split hands them out. */
export const JOBS = ['bills', 'debt', 'essentials', 'fun', 'saving'] as const
export type Job = (typeof JOBS)[number]

/** Which job each kind of line does: every kind of saving is one job. */
export const JOB_OF: Record<TrackedLine['kind'], Job> = {
  bill: 'bills',
  next_bills: 'bills',
  debt: 'debt',
  essentials: 'essentials',
  fun: 'fun',
  set_aside: 'saving',
  emergency_fund: 'saving',
  goal: 'saving',
  savings: 'saving',
}

export const JOB_WORDS: Record<Job, string> = {
  bills: 'Bills',
  debt: 'Cards',
  essentials: 'Essentials',
  fun: 'Fun money',
  saving: 'Saving',
}

/**
 * The one line every bill in the split is shown as: the bills this pay period
 * asks of the paycheck, paid or not; a card's minimum is in the card's line.
 */
export const BILLS_LINE_LABEL = 'Bills this paycheck pays'

/** What the bills line says of the bills behind it, which are listed under Spending. */
export const billsLineReason = (count: number): string =>
  count === 1 ? 'One bill, listed under Spending.' : `${count} bills, each listed under Spending.`

/**
 * The split with its bills folded into one line, where the first bill was:
 * Payday says how much of this paycheck goes to bills, and the bills
 * themselves live under Spending. A bill's progress is all or nothing, paid
 * or not, so the line counts what is paid so far and is done once every bill
 * with an amount is.
 */
export function withBillsAsOne(split: TrackedSplit): TrackedSplit {
  const bills = split.lines.filter((line) => line.kind === 'bill')
  if (bills.length === 0) return split
  const sum = (cents: (line: TrackedLine) => number) =>
    bills.reduce((total, line) => total + cents(line), 0)
  const amountCents = sum((line) => line.amountCents)
  const doneCents = sum((line) => line.doneCents)
  const billsLine: TrackedLine = {
    ...bills[0]!,
    label: BILLS_LINE_LABEL,
    reason: billsLineReason(bills.length),
    amountCents,
    doneCents,
    // The same test the server's progress uses: something asked, and all of it in.
    done: amountCents > 0 && doneCents >= amountCents,
    // Each bill has its own date; the line has none.
    dueDate: null,
  }
  const at = split.lines.indexOf(bills[0]!)
  const others = split.lines.filter((line) => line.kind !== 'bill')
  return { ...split, lines: [...others.slice(0, at), billsLine, ...others.slice(at)] }
}

/** Each job's share of the paycheck, in order, leaving out jobs with nothing in them. */
export function jobTotals(split: TrackedSplit): { job: Job; cents: number }[] {
  return JOBS.map((job) => ({
    job,
    cents: split.lines
      .filter((line) => JOB_OF[line.kind] === job)
      .reduce((sum, line) => sum + line.amountCents, 0),
  })).filter((total) => total.cents > 0)
}

/** Essentials and fun money are limits to stay under, not steps to take. */
export const isLimit = (line: TrackedLine): boolean =>
  line.kind === 'essentials' || line.kind === 'fun'

/**
 * Bills and card payments are amounts owed, so they show to the cent; saving
 * and spending are plans, so they round. The one place a paycheck's jobs
 * decide how exact they read.
 */
export const jobPrecision = (job: string): Precision =>
  job === 'bills' || job === 'debt' ? 'cents' : 'whole'

/** How exact a line of the split reads, by the job it does. */
export const linePrecision = (line: TrackedLine): Precision => jobPrecision(JOB_OF[line.kind])

/** Money that waits in checking for a later paycheck's bills: nothing to send, and nothing to spend. */
export const isKept = (line: TrackedLine): boolean => line.kind === 'next_bills'

/** Whether a line is a step to take; a line that asks for nothing has nothing to do. */
export const isStep = (line: TrackedLine): boolean =>
  !isLimit(line) && !isKept(line) && line.amountCents > 0

/** How many steps are done, of how many: "2 of 5 done". */
export function stepsDone(split: TrackedSplit): { done: number; of: number } {
  const steps = split.lines.filter(isStep)
  return { done: steps.filter((line) => line.done).length, of: steps.length }
}

/** A card's minimum and extra, what its debt costs a month, and how much of that the extra saves. */
function cardWords(line: TrackedLine, { money, exact }: MoneyText): string[] {
  const extra = line.amountCents - line.minimumCents
  const words: string[] = []
  if (line.minimumCents > 0 && extra > 0) {
    words.push(`${exact(line.minimumCents)} minimum plus ${exact(extra)} extra.`)
  }
  if (line.interestCents > 0) {
    const saves =
      line.interestSavedCents > 0
        ? `, and this saves about ${money(line.interestSavedCents)} of it`
        : ''
    words.push(`About ${money(line.interestCents)} a month in interest${saves}.`)
  }
  return words
}

/** What the cards cost a month in interest, and how much of it this paycheck's extra saves. */
export function cardInterest(split: TrackedSplit): { costCents: number; savedCents: number } {
  const debts = split.lines.filter((line) => line.kind === 'debt')
  return {
    costCents: debts.reduce((sum, line) => sum + line.interestCents, 0),
    savedCents: debts.reduce((sum, line) => sum + line.interestSavedCents, 0),
  }
}

/**
 * The interest callout in words, worded as on Accounts (CardsCostSentence)
 * since it is the same figure: "Carrying these balances
 * costs about $164 a month in interest. ..."
 */
export function cardInterestWords(
  interest: { costCents: number; savedCents: number },
  money: Money,
): string {
  const cost = `Carrying these balances costs about ${money(interest.costCents)} a month in interest.`
  if (interest.savedCents === 0) return `${cost} Anything past the minimums brings that down.`
  return `${cost} This paycheck's extra saves about ${money(interest.savedCents)} of it.`
}

/** The day a line is about: when it is due, or the paycheck it is kept for. */
function dayWords({ dueDate, forPayday }: TrackedLine, date: Dates): string[] {
  if (forPayday) return [`It is for your ${date(forPayday)} paycheck.`]
  return dueDate ? [`Due ${date(dueDate)}.`] : []
}

/** Why a step has its amount, and its day; a card's breakdown is in CardShares.tsx and the drill. */
export const stepReason = (line: TrackedLine, date: Dates): string =>
  [line.reason, ...dayWords(line, date)].join(' ')

/** Why a line has its amount, with a card's breakdown and its day: "... Due Dec 3." */
export function lineReason(line: TrackedLine, date: Dates, text: MoneyText): string {
  const card = line.kind === 'debt' ? cardWords(line, text) : []
  return [line.reason, ...card, ...dayWords(line, date)].join(' ')
}

/** Whether spending has run past what the split gives it. */
export const isOver = (line: TrackedLine): boolean =>
  isLimit(line) && line.doneCents > line.amountCents

/** What is left of a limit, and that much a day until payday. */
function leftWords(line: TrackedLine, money: Money, days: number): string {
  const left = line.amountCents - line.doneCents
  return `${money(left)} left, about ${money(Math.floor(left / days))} a day until payday`
}

/**
 * How far a line has got since payday, in words: what is left of a limit and
 * that much a day, a step done, or how much has gone toward it. Empty for a
 * line that asks for nothing.
 */
export function progressWords(
  line: TrackedLine,
  { money, exact }: MoneyText,
  days: number,
): string {
  if (isOver(line)) return `${money(line.doneCents - line.amountCents)} past it so far`
  if (isLimit(line)) return leftWords(line, money, days)
  if (isKept(line)) return 'Stays in checking'
  if (line.amountCents === 0) return ''
  if (line.done) return line.kind === 'bill' ? 'Paid' : 'Done'
  if (line.doneCents === 0) return 'Not yet'
  return `${exact(line.doneCents)} of ${exact(line.amountCents)} so far`
}

/** How full a line's bar is, from 0 to 100; anything toward a line that asks for nothing fills it. */
export function progressPercent(line: TrackedLine): number {
  if (line.amountCents <= 0) return line.doneCents > 0 ? 100 : 0
  return Math.min(100, Math.round((line.doneCents / line.amountCents) * 100))
}

/** The money the split plans: the paycheck and the cash already in checking (or less what it is overdrawn). */
export const moneyToPlan = (split: Pick<TrackedSplit, 'paycheckCents' | 'carriedCents'>): number =>
  split.paycheckCents + split.carriedCents

/** What the cash carried in is called beside the paycheck. */
export const carriedLabel = (carriedCents: number): string =>
  carriedCents < 0 ? 'checking is overdrawn' : 'already in checking'

/** How the split comes back to the owner when the musts outrun the paycheck. */
export const shortWords = (cents: number, money: Money): string =>
  `Bills, card minimums and essentials come to ${money(cents)} more than you have to plan, so nothing is left for fun or saving this time.`

/** How the steps get checked off, said once on the card. */
export const CHECKS_OFF = 'Steps check off as your banks show them.'

/** The card plans, as the switch names them, in the order the payoff page shows them. */
export const CARD_PLANS: readonly { value: CardPlan; label: string }[] = PLAN_ORDER.map(
  (value) => ({ value, label: PLAN_NAMES[value] }),
)

/**
 * What each card plan does, in one line under the switch. The safety fund's
 * size and share are the owner's to set, so neither is named here.
 */
export function cardPlanWords(plan: CardPlan): string {
  switch (plan) {
    case 'split':
      return "What's left is shared between your safety fund and your highest rate card until the fund is full. Then it all goes to cards."
    case 'statement':
      return 'Statement balances are paid first, so they cost no interest. Then the rest goes as Split with savings does.'
    case 'minimums':
      return 'Cards get only their minimums. The rest goes to saving.'
  }
}
