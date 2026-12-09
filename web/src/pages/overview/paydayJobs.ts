// The paycheck's four jobs (the server's playbook/jobs.ts) as parts of one
// strip: each named and colored the same wherever the plan is drawn. Pure.

import type { Playbook } from '../../api/client'
import type { StripPart } from '../../components/charts/ShareStrip'
import { CATEGORY_COLORS } from '../../lib/theme'

type Job = Playbook['jobs'][number]

/** A job's name and color. No red: none of these is a problem. */
const JOB_LOOK: Record<Job['kind'], { label: string; color: string }> = {
  bills: { label: 'Bills', color: CATEGORY_COLORS[7][1] },
  debt: { label: 'Cards and loans', color: CATEGORY_COLORS[4][1] },
  saving: { label: 'Savings', color: CATEGORY_COLORS[2][1] },
  spending: { label: 'To spend', color: CATEGORY_COLORS[0][1] },
}

/** The jobs as strip parts, each its share of the paycheck they come to. */
export function jobParts(jobs: readonly Job[]): StripPart[] {
  const total = jobs.reduce((sum, job) => sum + job.cents, 0)
  return jobs.map((job) => ({
    key: job.kind,
    ...JOB_LOOK[job.kind],
    cents: job.cents,
    part: job.cents / total,
  }))
}
