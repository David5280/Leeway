// A paycheck's plan at a glance: the split's many lines (split.ts) gathered
// into four jobs (bills, cards and loans, savings, spending), the one shape
// the payday notification and Home's payday card both tell it in.

import type { PaycheckPlan } from './plan.js'
import type { PaycheckSplit, SplitKind } from './split.js'

/** The jobs, in the order the money goes. */
export const JOB_KINDS = ['bills', 'debt', 'saving', 'spending'] as const

export type JobKind = (typeof JOB_KINDS)[number]

export interface PaycheckJob {
  kind: JobKind
  cents: number
}

/** The job each kind of split line does. */
const JOB_OF: Record<SplitKind, JobKind> = {
  bill: 'bills',
  debt: 'debt',
  essentials: 'spending',
  fun: 'spending',
  set_aside: 'saving',
  emergency_fund: 'saving',
  goal: 'saving',
  savings: 'saving',
}

/**
 * What the paycheck goes to, by job, leaving out a job given nothing. From
 * the split when there is one; else from the plan's bills, set-asides and
 * everyday money, once a usual paycheck is known; else nothing.
 */
export function paycheckJobs(
  split: Pick<PaycheckSplit, 'lines'> | null,
  plan: Pick<PaycheckPlan, 'billsCents' | 'setAsideCents' | 'everydayCents'>,
): PaycheckJob[] {
  const totals = new Map<JobKind, number>(JOB_KINDS.map((kind) => [kind, 0]))
  if (split) {
    for (const line of split.lines) {
      const kind = JOB_OF[line.kind]
      totals.set(kind, totals.get(kind)! + line.amountCents)
    }
  } else if (plan.everydayCents !== null) {
    // Everyday money is known exactly when a usual paycheck is.
    totals.set('bills', plan.billsCents)
    totals.set('saving', plan.setAsideCents)
    totals.set('spending', plan.everydayCents)
  }
  return JOB_KINDS.map((kind) => ({ kind, cents: totals.get(kind)! })).filter(
    (job) => job.cents > 0,
  )
}
