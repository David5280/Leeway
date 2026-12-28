// Reading saved holdings and trades back as summaries (summary.ts), for the
// owner's counted accounts only: hidden accounts and ones the bank no longer
// shares stay out, as they do from every other total. Names come back with
// any account number taken out, as transaction names do, since these reach
// Ask Leeway and the MCP.

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import { accountMasks } from '../accounts.js'
import { carriesMask } from '../accountNumber.js'
import { safeName, type AccountMasks } from '../safeName.js'
import { growthOf, type Growth } from './growth.js'
import {
  accountInvestments,
  type AccountInvestments,
  type Holding,
  type InvestmentActivity,
} from './summary.js'

/**
 * The accounts a summary is for: counted ones, or just the one asked about,
 * whose own page shows its holdings even when it is hidden from totals.
 */
const COUNTED = `(($1::uuid IS NULL AND a.unshared_at IS NULL AND NOT a.hidden) OR a.id = $1)`

export interface HeldInvestments extends AccountInvestments {
  /** Null while its trades don't reach back to when money first went in. */
  growth: Growth | null
}

/**
 * Each counted account that holds anything, with its growth and its last year.
 * Pass `accountId` for that account alone.
 */
export async function loadInvestments(
  db: Db,
  today: IsoDate,
  accountId: string | null = null,
): Promise<HeldInvestments[]> {
  const holdings = await db.query<Omit<Holding, 'gainCents'> & { accountId: string }>(
    `SELECT h.account_id AS "accountId", h.security_id AS "securityId", h.name, h.ticker,
       h.security_type AS "securityType", h.quantity, h.value_cents AS "valueCents",
       h.cost_basis_cents AS "costBasisCents"
     FROM account_holdings h JOIN accounts a ON a.id = h.account_id
     WHERE ${COUNTED}`,
    [accountId],
  )
  const trades = await db.query<InvestmentActivity & { accountId: string }>(
    `SELECT t.account_id AS "accountId", t.date, t.kind, t.name,
       t.security_name AS "securityName", t.ticker, t.quantity, t.amount_cents AS "amountCents",
       t.fees_cents AS "feesCents"
     FROM investment_transactions t JOIN accounts a ON a.id = t.account_id
     WHERE ${COUNTED}
     ORDER BY t.date DESC, t.id`,
    [accountId],
  )
  const { rows: balances } = await db.query<{ id: string; balanceCents: number | null }>(
    'SELECT id, balance_cents AS "balanceCents" FROM accounts',
  )
  const balanceOf = new Map(balances.map((one) => [one.id, one.balanceCents]))
  const masks = await accountMasks(db)
  // Accounts with holdings, in a steady order; one with trades alone has nothing to show.
  const ids = [...new Set(holdings.rows.map((h) => h.accountId))].sort()
  return ids.map((id) => {
    const activity = trades.rows.filter((t) => t.accountId === id).map((t) => safeTrade(t, masks))
    const held = accountInvestments(
      { accountId: id, balanceCents: balanceOf.get(id)! },
      holdings.rows
        .filter((h) => h.accountId === id)
        .map((h) => ({
          ...withoutAccount(h),
          name: securityName(h.name, masks) ?? h.ticker ?? HOLDING,
        })),
      activity,
      today,
    )
    return { ...held, growth: growthOf(held.balanceCents, held.holdings, activity) }
  })
}

/** What a holding or trade is called when its own name held only an account number. */
const HOLDING = 'Holding'
const ACTIVITY = 'Investment activity'

/**
 * A security's name, or null if it shows an account's mask. Its numbers stay:
 * unlike a bank's description, a fund's year or a bond's maturity is part
 * of the name ("Target Retirement 2050").
 */
function securityName(name: string, masks: AccountMasks): string | null {
  return masks.some((mask) => carriesMask(name, mask)) ? null : name
}

/** A trade without its account, its names free of account numbers. */
function safeTrade(
  trade: InvestmentActivity & { accountId: string },
  masks: AccountMasks,
): InvestmentActivity {
  return {
    ...withoutAccount(trade),
    name: safeName(trade.name, masks, ACTIVITY),
    securityName: trade.securityName ? securityName(trade.securityName, masks) : null,
  }
}

/** A row without the account it was read for. */
function withoutAccount<T extends { accountId: string }>({
  accountId: _accountId,
  ...rest
}: T): Omit<T, 'accountId'> {
  return rest
}
