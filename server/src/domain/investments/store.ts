// Reading a login's investments from the bank after each sync, and keeping
// them (account_holdings and investment_transactions, 044_investments.sql).
//
// Like card details (liabilities/store.ts), these add to a sync and never
// break one: a bank that is down for them is asked again next sync, and a
// login linked before Leeway read them is asked to reconnect once (sharing.ts).

import type pg from 'pg'
import type {
  BankHolding,
  BankInvestmentTransaction,
  BankProvider,
  InvestmentsResult,
} from '../../bank/provider.js'
import { BankError } from '../../bank/provider.js'
import { withTransaction } from '../../db/pool.js'
import { addDays, addMonths, type IsoDate } from '../../lib/dates.js'
import { statusAfter, type SharingStatus } from '../sharing.js'

/** How far back trades are read the first time: the two years Plaid keeps. */
const FIRST_READ_MONTHS = 24

/** How far back later syncs read again, so a trade the bank posts late is caught. */
const REREAD_DAYS = 30

/**
 * The trades to ask for: two years the first time (or while any investment
 * account on the login has none kept, as one newly added would), then the
 * last month, since the bank keeps no cursor for them as it does for
 * transactions.
 */
export function tradeWindow(today: IsoDate, haveTrades: boolean): [IsoDate, IsoDate] {
  return [haveTrades ? addDays(today, -REREAD_DAYS) : addMonths(today, -FIRST_READ_MONTHS), today]
}

/**
 * Asks the bank about a login's investments and saves the answer. Only a
 * login with an investment or retirement account the bank shares is asked;
 * one the bank already said no to after a reconnect is not.
 */
export async function refreshInvestments(
  db: pg.Pool,
  bank: BankProvider,
  token: string,
  connectionId: string,
  today: IsoDate,
): Promise<void> {
  const { rows } = await db.query<{
    current: SharingStatus | null
    invests: boolean
    haveTrades: boolean
  }>(
    `SELECT c.investments AS current,
       EXISTS (SELECT 1 FROM accounts a WHERE a.connection_id = c.id
         AND a.type = 'investment' AND a.unshared_at IS NULL) AS invests,
       -- Every shared investment account has trades kept, so a recent read is enough.
       NOT EXISTS (SELECT 1 FROM accounts a WHERE a.connection_id = c.id
         AND a.type = 'investment' AND a.unshared_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM investment_transactions t WHERE t.account_id = a.id))
         AS "haveTrades"
     FROM connections c WHERE c.id = $1`,
    [connectionId],
  )
  const login = rows[0]
  if (!login?.invests || login.current === 'unavailable') return

  const [since, until] = tradeWindow(today, login.haveTrades)
  let result: InvestmentsResult
  try {
    result = await bank.getInvestments(token, since, until)
  } catch (error) {
    if (error instanceof BankError) return
    throw error
  }
  await withTransaction(db, async (client) => {
    if (result.status === 'shared') {
      await saveHoldings(client, connectionId, result.holdings)
      await saveTrades(client, connectionId, result.transactions, since, until)
    } else {
      await forget(client, connectionId)
    }
    await client.query('UPDATE connections SET investments = $2 WHERE id = $1', [
      connectionId,
      statusAfter(result, login.current),
    ])
  })
}

/** Drops everything kept from a login that no longer shares investments. */
async function forget(db: pg.PoolClient, connectionId: string): Promise<void> {
  for (const table of ['account_holdings', 'investment_transactions']) {
    await db.query(
      `DELETE FROM ${table} t USING accounts a
       WHERE a.id = t.account_id AND a.connection_id = $1`,
      [connectionId],
    )
  }
}

/** Replaces a login's holdings with the bank's latest. Holdings of an account Leeway lacks are skipped. */
async function saveHoldings(
  db: pg.PoolClient,
  connectionId: string,
  holdings: BankHolding[],
): Promise<void> {
  await db.query(
    `DELETE FROM account_holdings h USING accounts a
     WHERE a.id = h.account_id AND a.connection_id = $1`,
    [connectionId],
  )
  // One statement for them all: a fund-heavy account can hold dozens.
  await db.query(
    `INSERT INTO account_holdings (account_id, security_id, name, ticker, security_type,
       quantity, value_cents, cost_basis_cents)
     SELECT a.id, h.security_id, h.name, h.ticker, h.security_type, h.quantity, h.value_cents,
       h.cost_basis_cents
     FROM unnest($2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::numeric[],
       $8::bigint[], $9::bigint[])
       AS h(account, security_id, name, ticker, security_type, quantity, value_cents,
         cost_basis_cents)
     JOIN accounts a ON a.connection_id = $1 AND a.provider_account_id = h.account
     ON CONFLICT (account_id, security_id) DO NOTHING`,
    [
      connectionId,
      holdings.map((h) => h.providerAccountId),
      holdings.map((h) => h.securityId),
      holdings.map((h) => h.name),
      holdings.map((h) => h.ticker),
      holdings.map((h) => h.securityType),
      holdings.map((h) => h.quantity),
      holdings.map((h) => h.valueCents),
      holdings.map((h) => h.costBasisCents),
    ],
  )
}

/**
 * Saves the trades from `since` to `until`: new ones added, known ones
 * updated, and any in that window the bank no longer lists (a cancelled
 * trade) removed. Older trades are left as they are.
 */
async function saveTrades(
  db: pg.PoolClient,
  connectionId: string,
  listed: BankInvestmentTransaction[],
  since: IsoDate,
  until: IsoDate,
): Promise<void> {
  // Paging by offset can repeat a trade when one posts mid-read, and one
  // insert cannot update the same row twice: the last copy wins.
  const trades = [...new Map(listed.map((t) => [t.providerTransactionId, t])).values()]
  const ids = trades.map((t) => t.providerTransactionId)
  await db.query(
    `DELETE FROM investment_transactions t USING accounts a
     WHERE a.id = t.account_id AND a.connection_id = $1
       AND t.date BETWEEN $2 AND $3 AND NOT t.provider_id = ANY($4::text[])`,
    [connectionId, since, until, ids],
  )
  await db.query(
    `INSERT INTO investment_transactions (account_id, provider_id, date, name, kind,
       security_name, ticker, quantity, amount_cents, fees_cents)
     SELECT a.id, t.provider_id, t.date, t.name, t.kind, t.security_name, t.ticker, t.quantity,
       t.amount_cents, t.fees_cents
     FROM unnest($2::text[], $3::text[], $4::date[], $5::text[], $6::text[], $7::text[],
       $8::text[], $9::numeric[], $10::bigint[], $11::bigint[])
       AS t(account, provider_id, date, name, kind, security_name, ticker, quantity,
         amount_cents, fees_cents)
     JOIN accounts a ON a.connection_id = $1 AND a.provider_account_id = t.account
     ON CONFLICT (provider_id) DO UPDATE SET
       account_id = EXCLUDED.account_id, date = EXCLUDED.date, name = EXCLUDED.name,
       kind = EXCLUDED.kind, security_name = EXCLUDED.security_name, ticker = EXCLUDED.ticker,
       quantity = EXCLUDED.quantity, amount_cents = EXCLUDED.amount_cents,
       fees_cents = EXCLUDED.fees_cents`,
    [
      connectionId,
      trades.map((t) => t.providerAccountId),
      ids,
      trades.map((t) => t.date),
      trades.map((t) => t.name),
      trades.map((t) => t.kind),
      trades.map((t) => t.securityName),
      trades.map((t) => t.ticker),
      trades.map((t) => t.quantity),
      trades.map((t) => t.amountCents),
      trades.map((t) => t.feesCents),
    ],
  )
}
