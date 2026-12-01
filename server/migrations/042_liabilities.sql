-- What the bank says about a card or loan beyond its balance (Plaid
-- Liabilities): when the next payment is due and how much, the last
-- statement, the last payment, whether it is overdue, and its interest
-- rates. Read on every sync and replaced whole, so a row is always the
-- bank's latest word. The owner's own APR and minimum on the account
-- (003_planning.sql) still win where they set one.
CREATE TABLE account_liabilities (
  account_id uuid PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('credit', 'student', 'mortgage')),
  next_payment_due_date date,
  -- The minimum on the latest statement; for a mortgage, its monthly payment.
  minimum_payment_cents bigint CHECK (minimum_payment_cents >= 0),
  last_statement_balance_cents bigint,
  last_statement_date date,
  last_payment_cents bigint,
  last_payment_date date,
  is_overdue boolean,
  -- A card's purchase APR, or a loan's interest rate, in basis points: 2499 is 24.99%.
  apr_bps integer CHECK (apr_bps BETWEEN 0 AND 10000),
  -- Every APR a card lists: [{ "type", "aprBps", "balanceCents", "interestCents" }].
  aprs jsonb NOT NULL DEFAULT '[]',
  -- Interest charged on the latest statement, across the card's APRs.
  interest_charged_cents bigint,
  -- When a loan is expected to be paid off (a student loan) or matures (a mortgage).
  payoff_date date,
  -- What a mortgage is behind by.
  past_due_cents bigint,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Whether a login shares those details: null until asked, "shared", "none"
-- when it has no card or loan the bank can describe, "needs_consent" while
-- the owner has to reconnect to share them, "asked" once they reconnected,
-- and "unavailable" when the bank still says no after that, so the owner is
-- asked once and never again.
ALTER TABLE connections
  ADD COLUMN liabilities text
    CHECK (liabilities IN ('shared', 'none', 'needs_consent', 'asked', 'unavailable'));
