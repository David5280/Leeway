// What a card's latest statement charged in interest, read from the card's own
// transactions. Many banks leave that figure out of a card's details, and
// without it a card paid in full every month would look like it carries its
// whole balance. The charge itself always shows as a transaction, within days
// of the statement, so its absence says the statement cost nothing.

/** The bank code every interest charge carries. */
export const INTEREST_CHARGE_CODE = 'BANK_FEES_INTEREST_CHARGE'

/** Days either side of a statement its interest charge posts within; statements are four weeks apart. */
const NEAR_DAYS = 7

/** Days back that hold the whole of the statement's own month. */
const CYCLE_DAYS = 31

/** Days for a charge to show, on a card that was charged the month before. */
const SETTLE_DAYS = 4

/** A settled interest charge on the account, dated between two offsets in days from its statement. */
const chargesBetween = (after: number, upTo: number) => `
  FROM transactions t
  WHERE t.account_id = a.id AND NOT t.pending
    AND t.provider_category_detailed = '${INTEREST_CHARGE_CODE}'
    AND t.date > l.last_statement_date + ${after} AND t.date <= l.last_statement_date + ${upTo}`

/**
 * In SQL, the interest charged on a card's latest statement as its own
 * transactions show it: 0 when none was, null when that cannot be told (a
 * loan, a card with too little history, or a statement too new to be sure).
 * Needs an account `a` and its bank details `l` (details.ts).
 */
export const OWN_INTEREST_COLUMN = `
  CASE WHEN l.kind = 'credit' AND l.last_statement_date IS NOT NULL THEN coalesce(
    (SELECT CASE WHEN count(*) > 0 THEN greatest(0, sum(t.amount_cents)) END
      ${chargesBetween(-NEAR_DAYS, NEAR_DAYS)}),
    CASE WHEN
      EXISTS (SELECT 1 FROM transactions t WHERE t.account_id = a.id
        AND t.date <= l.last_statement_date - ${CYCLE_DAYS})
      AND (l.updated_at::date >= l.last_statement_date + ${SETTLE_DAYS}
        OR NOT EXISTS (SELECT 1 ${chargesBetween(-NEAR_DAYS - CYCLE_DAYS, -NEAR_DAYS)}))
    THEN 0 END
  ) END`
