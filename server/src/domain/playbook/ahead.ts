// The next paycheck's plan, worked out in the last days before it lands, so
// Home can say where it will go before it does. It is the very plan the
// playbook makes on payday (planPaycheck, then splitPaycheck), only read
// early: its pay period runs from the next payday to the one after, and
// nothing in it is done yet. Suggestions only: nothing here moves money.

import type { Db } from '../../db/pool.js'
import { daysBetween, type IsoDate } from '../../lib/dates.js'
import { nextPeriodPayday } from '../pay/periodPayday.js'
import type { Settings } from '../settings.js'
import { paycheckJobs, type PaycheckJob } from './jobs.js'
import { planPaycheck, type PlanFacts } from './plan.js'
import { splitPaycheck } from './split.js'
import { readSplitFacts } from './splitFacts.js'
import type { PaySchedule } from './read.js'

/** How many days before payday the next paycheck's plan is worked out: the day before and the one before that. */
export const AHEAD_DAYS = 2

export interface PaycheckAhead {
  /** The payday the paycheck lands on. */
  payday: IsoDate
  paycheckCents: number
  /** Where it will go, as the playbook tells a paycheck's plan (jobs.ts), none of it done yet. */
  jobs: PaycheckJob[]
}

/**
 * The next paycheck's plan while its payday is at most AHEAD_DAYS away;
 * null any other day, while the payday or the usual paycheck is only an
 * estimate, or without enough history to plan from. `facts` are the current
 * paycheck's, so the next plan reads the same bills and set-asides, with the
 * cash checking should still hold when it lands.
 */
export async function readAhead(
  db: Db,
  settings: Settings,
  today: IsoDate,
  pay: PaySchedule,
  facts: PlanFacts & { paydayEstimate: boolean; carriedCents: number },
): Promise<PaycheckAhead | null> {
  const payday = facts.nextPayday
  const { paycheckCents, payCadence } = facts
  if (facts.paydayEstimate || paycheckCents === null || payCadence === null) return null
  if (daysBetween(today, payday) > AHEAD_DAYS) return null
  const plan = planPaycheck({
    ...facts,
    periodStart: payday,
    nextPayday: nextPeriodPayday(pay.schedule, payday, pay.given),
    // As the plan will read on payday, so a bill due that day is the new paycheck's.
    today: payday,
  })
  const split = await readSplitFacts(db, settings, today, {
    plan,
    setAsides: facts.setAsides,
    periodCadence: facts.periodCadence,
    payCadence,
    carriedCents: facts.carriedCents,
  })
  if (split === null) return null
  const lines = splitPaycheck(split).lines.map((line) => ({ ...line, doneCents: 0 }))
  return { payday, paycheckCents, jobs: paycheckJobs({ lines }, plan) }
}
