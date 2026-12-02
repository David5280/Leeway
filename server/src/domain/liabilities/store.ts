// Reading a login's card and loan details from the bank after each sync, and
// keeping the latest of them (account_liabilities, 042_liabilities.sql).
//
// These details add to a sync and never break one: a bank that is down for
// them is asked again next sync. A login linked before Leeway read them has to
// be reconnected once to share them (connections.liabilities); if the bank
// still says no after that, or never shares them at all, it is not asked
// about again.

import type { BankLiability, BankProvider, LiabilitiesResult } from '../../bank/provider.js'
import { BankError } from '../../bank/provider.js'
import type { Db } from '../../db/pool.js'

/** Where a login stands on sharing them (see 042_liabilities.sql). */
export type LiabilitiesStatus = 'shared' | 'none' | 'needs_consent' | 'asked' | 'unavailable'

/**
 * The status after the bank's answer. A login the owner already reconnected
 * to share them that still says no is "unavailable": asking again would only
 * send them round in a circle.
 */
export function statusAfter(
  result: LiabilitiesResult,
  current: LiabilitiesStatus | null,
): LiabilitiesStatus {
  if (result.status !== 'needs_consent') return result.status
  return current === 'asked' || current === 'unavailable' ? 'unavailable' : 'needs_consent'
}

/**
 * Asks the bank about a login's cards and loans and saves the answer. Only a
 * login with a card or loan is asked; one the bank already said no to after
 * a reconnect is not. A bank failure is left for the next sync.
 */
export async function refreshLiabilities(
  db: Db,
  bank: BankProvider,
  token: string,
  connectionId: string,
): Promise<void> {
  const { rows } = await db.query<{
    current: LiabilitiesStatus | null
    owes: boolean
    institutionId: string | null
  }>(
    `SELECT c.liabilities AS current, c.institution_id AS "institutionId",
       EXISTS (SELECT 1 FROM accounts a WHERE a.connection_id = c.id
         AND a.type IN ('credit', 'loan') AND a.unshared_at IS NULL) AS owes
     FROM connections c WHERE c.id = $1`,
    [connectionId],
  )
  const login = rows[0]
  if (!login?.owes || login.current === 'unavailable') return

  let result: LiabilitiesResult
  try {
    result = await bank.getLiabilities(token)
  } catch (error) {
    if (error instanceof BankError) return
    throw error
  }
  await saveLiabilities(db, connectionId, result.status === 'shared' ? result.liabilities : [])
  let status = statusAfter(result, login.current)
  // A bank that never shares them would only fail the reconnect asked for.
  if (status === 'needs_consent' && (await neverShares(bank, login.institutionId))) {
    status = 'unavailable'
  }
  await db.query('UPDATE connections SET liabilities = $2 WHERE id = $1', [connectionId, status])
}

/** Whether the bank says it never shares cards' details; false when it cannot say. */
async function neverShares(bank: BankProvider, institutionId: string | null): Promise<boolean> {
  if (!institutionId) return false
  try {
    return (await bank.sharesCardDetails(institutionId)) === false
  } catch (error) {
    if (error instanceof BankError) return false
    throw error
  }
}

/**
 * Replaces a login's saved details with the bank's latest: rows for accounts
 * it describes, and none for its other accounts, so nothing stale lingers.
 * Details for an account Leeway does not have are skipped.
 */
async function saveLiabilities(
  db: Db,
  connectionId: string,
  liabilities: BankLiability[],
): Promise<void> {
  await db.query(
    `DELETE FROM account_liabilities l USING accounts a
     WHERE a.id = l.account_id AND a.connection_id = $1
       AND NOT a.provider_account_id = ANY($2::text[])`,
    [connectionId, liabilities.map((one) => one.providerAccountId)],
  )
  // One at a time: a login has a handful of cards and loans.
  for (const one of liabilities) {
    await db.query(
      `INSERT INTO account_liabilities (account_id, kind, next_payment_due_date,
         minimum_payment_cents, last_statement_balance_cents, last_statement_date,
         last_payment_cents, last_payment_date, is_overdue, apr_bps, aprs,
         interest_charged_cents, payoff_date, past_due_cents)
       SELECT a.id, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13, $14, $15
       FROM accounts a WHERE a.connection_id = $1 AND a.provider_account_id = $2
       ON CONFLICT (account_id) DO UPDATE SET
         kind = EXCLUDED.kind, next_payment_due_date = EXCLUDED.next_payment_due_date,
         minimum_payment_cents = EXCLUDED.minimum_payment_cents,
         last_statement_balance_cents = EXCLUDED.last_statement_balance_cents,
         last_statement_date = EXCLUDED.last_statement_date,
         last_payment_cents = EXCLUDED.last_payment_cents,
         last_payment_date = EXCLUDED.last_payment_date, is_overdue = EXCLUDED.is_overdue,
         apr_bps = EXCLUDED.apr_bps, aprs = EXCLUDED.aprs,
         interest_charged_cents = EXCLUDED.interest_charged_cents,
         payoff_date = EXCLUDED.payoff_date, past_due_cents = EXCLUDED.past_due_cents,
         updated_at = now()`,
      [
        connectionId,
        one.providerAccountId,
        one.kind,
        one.nextPaymentDueDate,
        one.minimumPaymentCents,
        one.lastStatementBalanceCents,
        one.lastStatementDate,
        one.lastPaymentCents,
        one.lastPaymentDate,
        one.isOverdue,
        one.aprBps,
        JSON.stringify(one.aprs),
        interestCharged(one),
        one.payoffDate,
        one.pastDueCents,
      ],
    )
  }
}

/** Interest on the latest statement across a card's rates, or null when the bank gave none. */
export function interestCharged(liability: Pick<BankLiability, 'aprs'>): number | null {
  const charges = liability.aprs
    .map((apr) => apr.interestCents)
    .filter((cents): cents is number => cents !== null)
  return charges.length === 0 ? null : charges.reduce((sum, cents) => sum + cents, 0)
}
