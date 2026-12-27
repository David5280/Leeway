-- Purchases a card lets the owner pay off in equal monthly parts at 0%. Banks
-- send no sign of one, so only the owner's word makes a plan. What is left on
-- it, and what each month asks, are worked out from these (paymentPlans/plan.ts).
CREATE TABLE IF NOT EXISTS payment_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  name text NOT NULL,
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  months integer NOT NULL CHECK (months BETWEEN 2 AND 60),
  -- The day of the purchase: the next statement asks for the first payment.
  started_on date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS payment_plans_account ON payment_plans (account_id);

-- Purchases that looked like one, which the owner said are not.
CREATE TABLE IF NOT EXISTS payment_plan_refusals (
  transaction_id uuid PRIMARY KEY REFERENCES transactions (id) ON DELETE CASCADE
);
