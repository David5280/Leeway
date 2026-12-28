// What this pay period has already sent to the cards and to savings when its
// plan is made. A plan made again after payday (keepPlan.ts), as when a bill
// is added, starts from the paycheck and the cash it landed on, and part of
// that may be gone: left out, the plan would give the same dollars twice, and
// ask for more than checking holds. So what was sent is part of the plan, on
// the lines it went to (split.ts), where progress finds it done (progress.ts).
//
// It is counted as that progress counts it, payments on their way included,
// so the two always agree. A payment into a loan is left out: it is a tracked
// bill's or counted spending already (splitDebts.ts).

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import { listAccounts, type Account } from '../accounts.js'
import type { Settings } from '../settings.js'
import type { PaycheckPlan } from './plan.js'
import { ids, paidIntoBetween, putByAccountIds, readWindow, savedBetween } from './progressFacts.js'
import type { SplitDebt } from './split.js'

export interface AlreadySent {
  /** Each card something was paid into, with how much. */
  cards: { card: Pick<Account, 'id' | 'name'>; cents: number }[]
  /** Moved into savings and investments, less what came back out. */
  savedCents: number
}

/** What was sent since the pay period's payday, as of today. */
export async function alreadySent(
  db: Db,
  settings: Settings,
  { periodStart, nextPayday }: Pick<PaycheckPlan, 'periodStart' | 'nextPayday'>,
  today: IsoDate,
): Promise<AlreadySent> {
  // One at a time: db may be a transaction's client, which runs one query at once.
  const window = readWindow({ start: periodStart, end: nextPayday }, today)
  const accounts = await listAccounts(db, false)
  const cards = accounts.filter((account) => account.type === 'credit')
  const paid = await paidIntoBetween(db, ids(cards), window, today)
  const saving = await putByAccountIds(db, settings, today, accounts)
  return {
    cards: cards.flatMap((card) => {
      const cents = paid.get(card.id) ?? 0
      return cents > 0 ? [{ card, cents }] : []
    }),
    savedCents: await savedBetween(db, saving, window),
  }
}

/** All of it together, which checking no longer holds. */
export const sentInAll = ({ cards, savedCents }: AlreadySent): number =>
  cards.reduce((sum, { cents }) => sum + cents, savedCents)

/** A card paid off this pay period, which owes nothing more. */
const paidOff = ({ id: accountId, name }: Pick<Account, 'id' | 'name'>): SplitDebt => ({
  accountId,
  name,
  paydownCents: 0,
  statementCents: 0,
  aprBps: null,
  interestCents: 0,
  minimumCents: 0,
  minimumDueCents: 0,
  dueDate: null,
})

/** The debts with what was already sent to each, one paid off since included. Pure. */
export function withSent(debts: SplitDebt[], { cards }: Pick<AlreadySent, 'cards'>): SplitDebt[] {
  const sent = new Map(cards.map(({ card, cents }) => [card.id, cents]))
  const cleared = cards
    .filter(({ card }) => !debts.some((debt) => debt.accountId === card.id))
    .map(({ card }) => paidOff(card))
  return [...debts, ...cleared].map((debt) => {
    const sentCents = sent.get(debt.accountId)
    return sentCents === undefined ? debt : { ...debt, sentCents }
  })
}
