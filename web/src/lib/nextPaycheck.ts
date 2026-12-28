// What the next paycheck can do, from the same paychecks ahead Horizon draws:
// how much it can send to the debt that costs most, or how far it falls short
// of its own bills. Pure.

import type { Output } from '../api/client'

type Horizon = Output<'get_horizon'>
type Paychecks = Pick<NonNullable<Horizon['paychecks']>, 'stretches' | 'spareCents'>

export type NextPaycheck = { payday: string } & (
  | { kind: 'short'; cents: number }
  | {
      kind: 'send'
      /** The card or loan it goes to. */
      name: string
      cents: number
      /** What each dollar sent saves in a year. */
      percent: number
    }
)

/** Less than this either way is too little to plan on: a tank of gas would change it. */
const LEAST_CENTS = 2_000

/** What to look to on the next payday; null with no paycheck ahead, no debt to send to, or too little either way. */
export function nextPaycheck(
  { nextDollar, ahead }: Pick<Horizon, 'nextDollar' | 'ahead'>,
  { stretches, spareCents }: Paychecks,
): NextPaycheck | null {
  const index = stretches.findIndex(({ paid }) => paid)
  if (index < 0) return null
  const payday = stretches[index]!.from
  const spare = spareCents[index]!
  if (spare <= -LEAST_CENTS) return { payday, kind: 'short', cents: -spare }
  const use = nextDollar.uses.find(({ kind }) => kind === 'free_statement' || kind === 'debt')
  const debt = ahead?.facts.debts.find(({ accountId }) => accountId === use?.accountId)
  if (!use || !debt) return null
  const cents = Math.min(spare, Math.max(debt.paydownCents, debt.statementCents))
  if (cents < LEAST_CENTS) return null
  return { payday, kind: 'send', name: debt.name, cents, percent: use.percent }
}
