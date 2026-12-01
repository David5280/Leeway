// Reading saved holdings and trades back as summaries (summary.ts), for the
// owner's counted accounts only: hidden accounts and ones the bank no longer
// shares stay out, as they do from every other total. Names come back with
// any account number taken out, as transaction names do, since these reach
// Ask Leeway and the MCP.

import type { Db } from '../../db/pool.js'
import { addDays, type IsoDate } from '../../lib/dates.js'
import { accountMasks } from '../accounts.js'
import { safeName, type AccountMasks } from '../safeName.js'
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

/**
 * Each counted account that holds anything, with its last year of activity.
 * Pass `accountId` for that account alone.
 */
export async function loadInvestments(
  db: Db,
  today: IsoDate,
  accountId: string | null = null,
): Promise<AccountInvestments[]> {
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
     WHERE ${COUNTED} AND t.date > $2
     ORDER BY t.date DESC, t.id`,
    [accountId, addDays(today, -365)],
  )
  const masks = await accountMasks(db)
  // Accounts with holdings, in a steady order; one with trades alone has nothing to show.
  const ids = [...new Set(holdings.rows.map((h) => h.accountId))].sort()
  return ids.map((id) =>
    accountInvestments(
      id,
      holdings.rows
        .filter((h) => h.accountId === id)
        .map((h) => ({ ...withoutAccount(h), name: safeName(h.name, masks, h.ticker ?? HOLDING) })),
      trades.rows.filter((t) => t.accountId === id).map((t) => safeTrade(t, masks)),
      today,
    ),
  )
}

/** What a holding or trade is called when its own name held only an account number. */
const HOLDING = 'Holding'
const ACTIVITY = 'Investment activity'

/** A trade without its account, its names free of account numbers. */
function safeTrade(
  trade: InvestmentActivity & { accountId: string },
  masks: AccountMasks,
): InvestmentActivity {
  return {
    ...withoutAccount(trade),
    name: safeName(trade.name, masks, ACTIVITY),
    securityName: trade.securityName ? safeName(trade.securityName, masks, '') || null : null,
  }
}

/** A row without the account it was read for. */
function withoutAccount<T extends { accountId: string }>({
  accountId: _accountId,
  ...rest
}: T): Omit<T, 'accountId'> {
  return rest
}
