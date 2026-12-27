-- What one of a bill's payments came to on average over its own last year,
-- worked out by Leeway (domain/billYears.ts) for a bill that moves with the
-- season; null for a steady one, or with less than a year to go by. An
-- average the owner gives (average_cents) is counted on before it.
ALTER TABLE bills
  ADD COLUMN IF NOT EXISTS learned_average_cents integer CHECK (learned_average_cents > 0);
