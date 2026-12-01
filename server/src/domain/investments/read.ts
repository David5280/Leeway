// Reading saved holdings and trades back as summaries (summary.ts), for the
// owner's counted accounts only: hidden accounts and ones the bank no longer
// shares stay out, as they do from every other total.

import type { Db } from '../../db/pool.js'
import { addDays, type IsoDate } from '../../lib/dates.js'
import {
  accountInvestments,
  type AccountInvestments,
  type Holding,
  type InvestmentActivity,
} from './summary.js'

/** The accounts a summary is for: counted ones, or just the one asked about. */
const COUNTED = `a.unshared_at IS NULL AND NOT a.hidden AND ($1::uuid IS NULL OR a.id = $1)`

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
  // Accounts with holdings, in a steady order; one with trades alone has nothing to show.
  const ids = [...new Set(holdings.rows.map((h) => h.accountId))].sort()
  return ids.map((id) =>
    accountInvestments(
      id,
      holdings.rows.filter((h) => h.accountId === id).map(withoutAccount),
      trades.rows.filter((t) => t.accountId === id).map(withoutAccount),
      today,
    ),
  )
}

/** A row without the account it was read for. */
function withoutAccount<T extends { accountId: string }>({
  accountId: _accountId,
  ...rest
}: T): Omit<T, 'accountId'> {
  return rest
}
