// A paycheck's plan at a glance: the split's many lines (split.ts) gathered
// into four jobs (bills, cards and loans, savings, spending), the one shape
// the payday notification, Home's payday card and Payday's This paycheck all
// tell it in, each with how much of it the banks show done so far.

import type { PaycheckPlan } from './plan.js'
import type { TrackedLine } from './progress.js'
import type { SplitKind } from './split.js'

/** The jobs, in the order the money goes. */
export const JOB_KINDS = ['bills', 'debt', 'saving', 'spending'] as const

export type JobKind = (typeof JOB_KINDS)[number]

export interface PaycheckJob {
  kind: JobKind
  cents: number
  /**
   * How much of it is done: paid, put away, or for spending, spent. A step
   * counts no further than its amount; spending counts all of it, so it can
   * run past what was planned.
   */
  doneCents: number
}

/** The job each kind of split line does. */
const JOB_OF: Record<SplitKind, JobKind> = {
  bill: 'bills',
  next_bills: 'bills',
  debt: 'debt',
  essentials: 'spending',
  fun: 'spending',
  set_aside: 'saving',
  emergency_fund: 'saving',
  goal: 'saving',
  savings: 'saving',
}

/** How far one line counts toward its job: spending in full, money kept as done, a step up to its amount. */
function doneOf(line: Pick<TrackedLine, 'kind' | 'amountCents' | 'doneCents'>): number {
  if (line.kind === 'next_bills') return line.amountCents
  return JOB_OF[line.kind] === 'spending'
    ? line.doneCents
    : Math.min(line.doneCents, line.amountCents)
}

/**
 * What the paycheck goes to, by job, leaving out a job given nothing. From
 * the split when there is one; else from the plan's bills, set-asides and
 * everyday money, once a usual paycheck is known, with nothing yet followed
 * as done; else nothing.
 */
export function paycheckJobs(
  split: { lines: Pick<TrackedLine, 'kind' | 'amountCents' | 'doneCents'>[] } | null,
  plan: Pick<PaycheckPlan, 'billsCents' | 'setAsideCents' | 'everydayCents'>,
): PaycheckJob[] {
  const jobs = new Map<JobKind, PaycheckJob>(
    JOB_KINDS.map((kind) => [kind, { kind, cents: 0, doneCents: 0 }]),
  )
  if (split) {
    for (const line of split.lines) {
      const job = jobs.get(JOB_OF[line.kind])!
      job.cents += line.amountCents
      job.doneCents += doneOf(line)
    }
  } else if (plan.everydayCents !== null) {
    // Everyday money is known exactly when a usual paycheck is.
    jobs.get('bills')!.cents = plan.billsCents
    jobs.get('saving')!.cents = plan.setAsideCents
    jobs.get('spending')!.cents = plan.everydayCents
  }
  return [...jobs.values()].filter((job) => job.cents > 0)
}
