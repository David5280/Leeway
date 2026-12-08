-- Bills tracked before Leeway read a repeating charge's kind from the bank's
-- category (Dec 7, 2026) kept the old guess: streaming whose price tax moved
-- by cents read as a bill, and a buy now, pay later payment as a
-- subscription. Each such bill now takes the kind tracking it today would
-- give, from the bank's usual category for the charges it matches, read as
-- kindOfSeries reads it (src/domain/recurringSeries.ts). Bills tracked since
-- then, and bills the bank's category leaves unsure, keep the kind they have.
-- The pattern is read against the bank's text whatever the bill's reads says:
-- that text holds the shown name too, only a kind is set and nothing is shown,
-- and a database that runs this before 016_bill_reads.sql has no reads yet.
WITH usual AS (
  SELECT b.id,
    mode() WITHIN GROUP (
      ORDER BY coalesce(t.provider_category_detailed, t.provider_category_primary)
    ) AS code
  FROM bills b
  JOIN transactions t ON t.amount_cents > 0
    AND position(
      merchant_key(b.match_pattern) IN merchant_key(coalesce(t.merchant_name, '') || ' ' || t.name)
    ) > 0
  WHERE b.match_pattern IS NOT NULL AND b.created_at < '2026-12-08'
  GROUP BY b.id
)
UPDATE bills b SET kind = CASE
    WHEN usual.code ~ '^(LOAN_PAYMENTS|RENT_AND_UTILITIES|GENERAL_SERVICES_INSURANCE)' THEN 'bill'
    WHEN usual.code ~ '^(ENTERTAINMENT_TV_AND_MOVIES|ENTERTAINMENT_MUSIC_AND_AUDIO)' THEN 'subscription'
    ELSE b.kind
  END
FROM usual
WHERE usual.id = b.id;
