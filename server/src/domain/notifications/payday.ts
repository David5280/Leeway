// The payday notification: once a new paycheck has landed, one alert says so,
// with the plan for it in four jobs (playbook/jobs.ts), and opens Plan. Kept
// once per payday, so a paycheck is news once.

import type { Db } from '../../db/pool.js'
import { APP_PATHS } from '../../lib/appPaths.js'
import { daysBetween, type IsoDate } from '../../lib/dates.js'
import type { AlertFormat } from '../accountAlerts.js'
import type { JobKind, PaycheckJob } from '../playbook/jobs.js'
import { readPaySchedule } from '../playbook/payPeriod.js'
import { JUST_PAID_DAYS, readPlaybook, type Playbook } from '../playbook/read.js'
import { closedPayPeriod, landedOn } from '../playbook/window.js'
import type { Settings } from '../settings.js'
import type { Candidate } from './words.js'

/** What each job's money is for, after its amount. */
const JOB_WORDS: Record<JobKind, string> = {
  bills: 'to bills',
  debt: 'to cards and loans',
  saving: 'to savings',
  spending: 'to spend',
}

/** "$1,240 to bills, $300 to cards and loans and $560 to spend". */
export function jobsLine(
  jobs: readonly Pick<PaycheckJob, 'kind' | 'cents'>[],
  format: Pick<AlertFormat, 'money'>,
): string {
  const parts = jobs.map((job) => `${format.money(job.cents)} ${JOB_WORDS[job.kind]}`)
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]!
}

/**
 * Whether the paycheck for this payday is in: one of the main job's paychecks
 * landed on it, or early for it (landedOn). Pay the owner entered alone has
 * no paychecks to look for, so its payday is taken as it comes.
 */
export function paycheckIn(payday: IsoDate, landed: readonly IsoDate[]): boolean {
  return landed.length === 0 || landed.includes(landedOn(payday, landed))
}

/** The payday notification for this playbook: one while its paycheck is new, else none. */
export function paydayCandidates(
  playbook: Pick<Playbook, 'lastPayday' | 'justPaid' | 'jobs'>,
  format: Pick<AlertFormat, 'money'>,
): Candidate[] {
  const { lastPayday, jobs } = playbook
  if (!playbook.justPaid || lastPayday === null) return []
  const plan = jobs.length > 0 ? `The plan: ${jobsLine(jobs, format)}.` : 'See what it covers.'
  return [
    {
      kind: 'payday',
      subject: `payday:${lastPayday}`,
      title: 'Payday',
      message: `Your paycheck is here. ${plan}`,
      // No amounts on a locked screen.
      pushBody: 'Your paycheck is here. See the plan for it.',
      link: APP_PATHS.plan,
    },
  ]
}

/**
 * The payday notification as of today. The pay schedule is read first, and
 * the whole playbook only in the few days after a payday whose paycheck is in.
 */
export async function readPaydayCandidates(
  db: Db,
  settings: Settings,
  today: IsoDate,
  now: Date,
  format: Pick<AlertFormat, 'money'>,
): Promise<Candidate[]> {
  const pay = await readPaySchedule(db, settings, today)
  const period = pay && closedPayPeriod(pay.schedule, today, pay.given)
  if (!period || daysBetween(period.end, today) >= JUST_PAID_DAYS) return []
  if (!paycheckIn(period.end, pay.landed)) return []
  return paydayCandidates(await readPlaybook(db, settings, today, now), format)
}
