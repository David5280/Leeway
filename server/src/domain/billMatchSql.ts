// The SQL that decides which transaction pays which bill, shared by the
// bill's status (bills.ts) and what bills take out of everyday spending
// (paidToBills.ts), so the two always agree. It imports nothing, so every
// module can build its queries from it when it loads.

/** A payment as a bill counts it: money out, not excluded, on an account that is shown. */
export const PAYMENT = 't.amount_cents > 0 AND NOT t.excluded AND NOT a.hidden'

/**
 * The bills (as `b`) whose payments SQL finds: those that read the bank's
 * text for their pattern, and those with no pattern but a category, which
 * count a payment filed under that category for exactly their amount. So a
 * rule that files a payment is all the setup a bill like a loan sent to a
 * person needs. The rest are matched in code (billPayments.ts) or marked paid.
 */
export const MATCHED_IN_SQL = `(
  (b.match_pattern IS NOT NULL AND b.reads = 'bank_text')
  OR (b.match_pattern IS NULL AND b.category_id IS NOT NULL)
)`

/**
 * Whether the bill `b`'s amount moves by nature: seen when it was tracked, or
 * said by the owner, who gave it an average over the year.
 */
export const VARIES = '(b.amount_varies OR b.average_cents IS NOT NULL)'

/**
 * Whether the transaction `t` pays the bill `b`, for a bill MATCHED_IN_SQL:
 * its pattern inside the bank's merchant or description, compared as merchant
 * keys, or its category and exact amount. The one test, so the bill's status
 * and what it takes out of everyday spending (paidToBills.ts) agree.
 */
export const PAYS_BILL = `CASE
  WHEN b.match_pattern IS NOT NULL THEN b.reads = 'bank_text' AND position(
    merchant_key(b.match_pattern) IN merchant_key(coalesce(t.merchant_name, '') || ' ' || t.name)
  ) > 0
  ELSE t.category_id = b.category_id AND t.amount_cents = b.amount_cents
END`
