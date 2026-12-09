// How far apart a repeating charge's charges may fall for each cadence: what
// the recurring finder (recurring.ts) detects a series by, and what a price
// rise (leaks/priceRises.ts) checks the latest charge's timing against.
// Pure, with no database behind it, so the web app can bundle what imports it.

import type { Cadence } from '../lib/periods.js'

/**
 * A cadence's band: the gaps in days it allows, the charges a series needs
 * to be found, and how many days past its next date a series may go with no
 * charge before it counts as stopped.
 */
export interface CadenceBand {
  cadence: Cadence
  min: number
  max: number
  minCount: number
  graceDays: number
}

/**
 * The gap in days each cadence allows between two charges. Banks post a day
 * or two late and months differ in length, so each band has some slack. The
 * bands do not overlap. The grace grows with the cadence: a charge a few days
 * late is still coming, but a monthly one a week late was most likely
 * cancelled, and shows up again on its own if it is charged after all.
 */
export const CADENCE_BANDS: readonly CadenceBand[] = [
  { cadence: 'week', min: 6, max: 8, minCount: 4, graceDays: 3 },
  { cadence: 'biweek', min: 12, max: 16, minCount: 3, graceDays: 4 },
  { cadence: 'month', min: 27, max: 33, minCount: 3, graceDays: 5 },
  { cadence: 'quarter', min: 85, max: 97, minCount: 2, graceDays: 10 },
  { cadence: 'year', min: 355, max: 375, minCount: 2, graceDays: 14 },
]

/**
 * Whether a gap in days between two charges fits a cadence, with the same
 * slack detection allows. A cadence detection never finds (semimonth) fits none.
 */
export function fitsCadence(gapDays: number, cadence: Cadence): boolean {
  const band = CADENCE_BANDS.find((one) => one.cadence === cadence)
  return band !== undefined && gapDays >= band.min && gapDays <= band.max
}
