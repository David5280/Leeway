-- Split transactions: parts of one charge filed under other categories, like
-- the household goods in a grocery run. A part carves its amount out of the
-- transaction, and the rest stays under the transaction's own category, so
-- the bank changing the amount (a tip added when a charge posts) moves only
-- the rest: the parts never have to add up to the total again.
CREATE TABLE transaction_splits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id uuid NOT NULL REFERENCES transactions (id) ON DELETE CASCADE,
  category_id uuid REFERENCES categories (id) ON DELETE SET NULL,
  amount_cents bigint NOT NULL CHECK (amount_cents <> 0),
  -- The parts' order, as the owner listed them.
  position int NOT NULL
);
CREATE INDEX transaction_splits_transaction_idx ON transaction_splits (transaction_id);

-- A charge set aside when its account came back keeps its split, to put back
-- on the charge it becomes (heldCharges.ts), as it keeps its category.
ALTER TABLE held_charges ADD COLUMN splits jsonb NOT NULL DEFAULT '[]'::jsonb;

-- The parts that still fit their transaction: all of its direction, adding
-- up to less than the whole. A pending hold that posts for less, or a typed
-- amount edited below the parts or to the other sign, leaves a split that no
-- longer fits; it then counts as none, kept in case the amount comes back,
-- until the owner splits the transaction again. Totals and the transaction
-- as shown both read parts from here, so they never disagree.
CREATE VIEW fitting_splits AS
SELECT s.transaction_id, s.category_id, s.amount_cents, s.position
FROM transaction_splits s
JOIN (
  SELECT p.transaction_id
  FROM transaction_splits p JOIN transactions t ON t.id = p.transaction_id
  GROUP BY p.transaction_id, t.amount_cents
  HAVING bool_and(sign(p.amount_cents) = sign(t.amount_cents))
    AND abs(sum(p.amount_cents)) < abs(t.amount_cents)
) fits ON fits.transaction_id = s.transaction_id;

-- Every transaction as the totals count it: one line for one not split, and
-- for one split, a line for each part and one for the rest under its own
-- category. Each line keeps its transaction's id and the columns the totals
-- read, so a query that totals transactions totals these lines the same way;
-- one that keys or pairs by id reads `split` to know a line is only a share.
-- A part is filed by hand. Only those columns, so the view never holds up a
-- later change to any other.
CREATE VIEW transaction_lines AS
SELECT t.id, t.account_id, t.date, t.name, t.merchant_name,
  t.amount_cents - coalesce(p.cents, 0) AS amount_cents, t.pending, t.excluded,
  t.provider_category_primary, t.provider_category_detailed, t.category_id, t.category_source,
  p.cents IS NOT NULL AS split
FROM transactions t
LEFT JOIN (
  SELECT transaction_id, sum(amount_cents)::bigint AS cents
  FROM fitting_splits GROUP BY transaction_id
) p ON p.transaction_id = t.id
UNION ALL
SELECT t.id, t.account_id, t.date, t.name, t.merchant_name, s.amount_cents, t.pending, t.excluded,
  t.provider_category_primary, t.provider_category_detailed, s.category_id, 'manual', true
FROM fitting_splits s
JOIN transactions t ON t.id = s.transaction_id;
