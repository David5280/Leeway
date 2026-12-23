// Plain words for This paycheck (ThisPaycheck.tsx), kept apart from the card
// so they can be tested alone. The card reads differently as the pay period
// moves: on payday it asks for the money to be moved, mid period it compares
// spending with the plan so far, in the last days it counts down, and the
// day before payday it says what is left becomes the leftover. Every figure
// comes from the playbook as the server worked it out (jobs, spendable);
// only the words are made here.

import type { Playbook } from '../../../api/client'
import { daysBetween } from '../../../lib/dates'
import type { MoneyText } from '../../../lib/money'
import { jobPrecision } from './splitText'

export type PaycheckJob = Playbook['jobs'][number]
type Money = (cents: number) => string

/** Where the pay period stands, which sets what the card leads with. */
export type Moment = 'payday' | 'middle' | 'lastDays' | 'eve'

/** Days before payday that count as the last few. */
const LAST_DAYS = 3

/**
 * Spending within this share of the planned pace reads as on plan: a day's
 * groceries either way is not news.
 */
const ON_PACE_SHARE = 0.05

/** The moment for today, from whether pay just landed and the days to the next payday. */
export function momentOf(justPaid: boolean, daysLeft: number): Moment {
  if (justPaid) return 'payday'
  if (daysLeft <= 1) return 'eve'
  return daysLeft <= LAST_DAYS ? 'lastDays' : 'middle'
}

/** What the big figure is called at each moment. */
export const FIGURE_LABEL: Record<Moment, string> = {
  payday: 'Yours to spend until payday',
  middle: 'Left to spend',
  lastDays: 'Left to spend',
  eve: 'Left until payday',
}

/** What the big figure is called once spending is past the plan: how far past, so never "left". */
export const PAST_LABEL = 'Past your paycheck plan'

/** The line under how far past the plan spending is. */
export const pastWords = (daysLeft: number, payday: string): string =>
  `${dayCount(daysLeft)} until payday, ${payday}.`

/** What the jobs are called on the card's key, in the order the money goes. */
export const JOB_LABEL: Record<PaycheckJob['kind'], string> = {
  bills: 'Bills',
  debt: 'Cards',
  saving: 'Saving',
  spending: 'Spending',
}

/** The spending job, if the paycheck has one. */
const spendingOf = (jobs: readonly PaycheckJob[]) => jobs.find((job) => job.kind === 'spending')

/** What is still to be moved by hand: bills, cards and saving not yet done. */
export const toSendCents = (jobs: readonly PaycheckJob[]): number =>
  jobs
    .filter((job) => job.kind !== 'spending')
    .reduce((sum, job) => sum + Math.max(0, job.cents - job.doneCents), 0)

/** "1 day" or "4 days". */
const dayCount = (days: number) => (days === 1 ? '1 day' : `${days} days`)

/**
 * How spending compares with an even pace through the pay period: planned
 * spending times the share of the period gone (today included), less what
 * was spent. Positive is under pace. Null with nothing planned to spend.
 */
export function paceGapCents(
  spending: PaycheckJob | undefined,
  period: { start: string; nextPayday: string },
  today: string,
): number | null {
  if (!spending) return null
  const length = Math.max(1, daysBetween(period.start, period.nextPayday))
  const gone = Math.min(length, daysBetween(period.start, today) + 1)
  return Math.round((spending.cents * gone) / length) - spending.doneCents
}

/** The pace in words: on plan, or how far under or over what was planned by now. */
export function paceWords(gapCents: number, plannedCents: number, money: Money): string {
  if (Math.abs(gapCents) <= plannedCents * ON_PACE_SHARE) return "You're right on plan."
  return gapCents > 0
    ? `That's ${money(gapCents)} less than planned by now.`
    : `That's ${money(-gapCents)} more than planned by now.`
}

/** The facts the caption is told from. */
export interface CaptionFacts {
  moment: Moment
  jobs: readonly PaycheckJob[]
  perDayCents: number
  daysLeft: number
  /** The pay period, for the pace. */
  period: { start: string; nextPayday: string }
  today: string
  /** Payday as the owner reads it ("Fri, Dec 11"). */
  payday: string
}

/** The line under the big figure: what this moment of the pay period asks of the owner. */
export function captionWords(facts: CaptionFacts, money: Money): string {
  const perDay = `${money(facts.perDayCents)} a day for ${dayCount(facts.daysLeft)}`
  switch (facts.moment) {
    case 'payday': {
      const toSend = toSendCents(facts.jobs)
      return toSend > 0
        ? `Payday! Send ${money(toSend)} to bills, cards and saving first. Then it's ${perDay}.`
        : `Payday! Bills, cards and saving are handled, so it's ${perDay}.`
    }
    case 'middle': {
      const spending = spendingOf(facts.jobs)
      const gap = paceGapCents(spending, facts.period, facts.today)
      return gap === null ? `${perDay}.` : `${perDay}. ${paceWords(gap, spending!.cents, money)}`
    }
    case 'lastDays':
      return `${dayCount(facts.daysLeft)} to payday, ${money(facts.perDayCents)} a day.`
    case 'eve':
      return `Payday is ${facts.payday}. What's left becomes your leftover, with ideas for it.`
  }
}

/** What a step is once done: bills and cards paid, saving saved. */
const DONE_WORD: Record<Exclude<PaycheckJob['kind'], 'spending'>, string> = {
  bills: 'paid',
  debt: 'paid',
  saving: 'saved',
}

/** A job's state on the key: spending spent so far; a step done, part done, or still to send. */
export function jobState(job: PaycheckJob, { money, exact }: MoneyText): string {
  if (job.kind === 'spending') return `${money(job.doneCents)} spent`
  const done = DONE_WORD[job.kind]
  if (job.doneCents >= job.cents) return done
  const sofar = jobPrecision(job.kind) === 'cents' ? exact(job.doneCents) : money(job.doneCents)
  return job.doneCents === 0 ? 'to send' : `${sofar} ${done}`
}

/** How full a job's segment is, from 0 to 100. */
export const fillPercent = (job: PaycheckJob): number =>
  Math.min(100, Math.round((job.doneCents / job.cents) * 100))

/** Spending past what was planned, the one state the bar marks amber. */
export const isOverspent = (job: PaycheckJob): boolean =>
  job.kind === 'spending' && job.doneCents > job.cents
