-- What an investment or retirement account holds and what happened in it
-- (Plaid Investments). Both are the bank's word, read after each sync. They
-- sit apart from transactions on purpose: a buy, a sale or a dividend moves
-- money inside the account, so none of it is ever spending or income.

-- Each holding, replaced whole on every sync so it is always the latest.
CREATE TABLE account_holdings (
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  -- The bank's id for the security, stable from one sync to the next.
  security_id text NOT NULL,
  name text NOT NULL,
  ticker text,
  -- Plaid's security type: equity, etf, mutual fund, fixed income, cash,
  -- cryptocurrency, derivative, loan or other.
  security_type text,
  quantity numeric(24, 8) NOT NULL,
  value_cents bigint NOT NULL,
  -- What was paid for all of it, when the bank knows; gains need it.
  cost_basis_cents bigint,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, security_id)
);

-- Buys, sells, dividends, contributions and fees. Amounts follow Leeway's
-- rule: positive is cash leaving the account's cash (a buy, a fee), negative
-- is cash coming in (a sale, a dividend).
CREATE TABLE investment_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  provider_id text NOT NULL UNIQUE,
  date date NOT NULL,
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('buy', 'sell', 'dividend', 'interest', 'contribution',
    'withdrawal', 'fee', 'transfer', 'other')),
  security_name text,
  ticker text,
  quantity numeric(24, 8),
  amount_cents bigint NOT NULL,
  -- A trade's own fees, which the bank lists beside its amount.
  fees_cents bigint
);
CREATE INDEX investment_transactions_account_date ON investment_transactions (account_id, date);

-- Whether a login shares them; the same steps as connections.liabilities
-- (042_liabilities.sql), so the owner is asked to reconnect once at most.
ALTER TABLE connections
  ADD COLUMN investments text
    CHECK (investments IN ('shared', 'none', 'needs_consent', 'asked', 'unavailable'));
