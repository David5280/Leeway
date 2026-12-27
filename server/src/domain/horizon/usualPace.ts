// A usual month as the owner really lives it, from pay down to what is left:
// what the months ahead run on beside the plan, whose dates count on the
// budgets. Every part is counted once, and the parts always add up to pay.
//
// - What they live on is living.ts's, less card interest: the months ahead
//   charge that themselves.
// - Money sent to accounts Leeway cannot see is no spending, but it is not
//   there for the cards or a goal either, for as long as it goes on
//   (sentAway.ts).
// - A purchase on a 0% payment plan was spending on the day it was made, so
//   its months still to pay are taken out on their own (paymentPlans/ahead.ts).
// - What the budget sets aside for goals reaches them on its own (ahead.ts).

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import { perMonth } from '../../lib/periods.js'
import type { LivingParts } from '../living.js'
import { readUsualDays } from '../profile/income.js'
import type { FinancialProfile } from '../profile/profile.js'
import { readSentAway, type SentAway } from '../sentAway.js'
import type { Settings } from '../settings.js'

/** A usual month's money by where it goes; every part but what is left is 0 or more. */
export interface UsualPace extends LivingParts {
  payCents: number
  sentAwayCents: number
  /** When money was last sent away, and how Leeway knows it stopped, which leaves sentAwayCents 0. */
  sentAwayLast: SentAway['last']
  /** The part of yearlyCents already saved for, which the budgets hold too. */
  yearlySavedCents: number
  /** The part of bigCents bought for fun. */
  bigFunCents: number
  setAsideCents: number
  /** What 0% payment plans on the cards take each month, until each ends. */
  onPlansCents: number
  /** What is left for the cards and goals, below 0 when more goes out than comes in. */
  monthlyCents: number
}

/** The usual month in full; null with no pay or too little history to call one usual. */
export async function readUsualPace(
  db: Db,
  settings: Settings,
  { pay, monthly, living }: Pick<FinancialProfile, 'pay' | 'monthly' | 'living'>,
  { setAsideCents, onPlansCents }: Pick<UsualPace, 'setAsideCents' | 'onPlansCents'>,
  today: IsoDate,
): Promise<UsualPace | null> {
  const { incomeCents: payCents } = monthly
  if (payCents === null || living === null) return null
  const { ranges, days } = (await readUsualDays(db, pay.since, today))!
  const sentAway = await readSentAway(db, ranges, today, settings.transfersStoppedOn)
  const sentAwayCents = perMonth(sentAway.cents, days)
  const { billsCents, everydayCents, yearlyCents, bigCents, totalCents } = living
  const { yearlySavedCents, bigFunCents } = living
  return {
    ...{
      payCents,
      billsCents,
      everydayCents,
      yearlyCents,
      yearlySavedCents,
      bigCents,
      bigFunCents,
    },
    ...{ sentAwayCents, sentAwayLast: sentAway.last, setAsideCents, onPlansCents },
    monthlyCents: payCents - totalCents - sentAwayCents - setAsideCents - onPlansCents,
  }
}
