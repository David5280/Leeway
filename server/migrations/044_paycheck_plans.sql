-- The paycheck plan as it stood when each pay period began, so the amounts
-- it asks for hold still while the owner follows it. Worked out fresh, the
-- plan would shrink a card's line as soon as the card was paid, and the
-- Payday screen could never show that step done. One row per pay period.
CREATE TABLE paycheck_plans (
  period_start date PRIMARY KEY,
  next_payday date NOT NULL CHECK (next_payday > period_start),
  -- The split (playbook/split.ts) exactly as it was worked out.
  split jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
