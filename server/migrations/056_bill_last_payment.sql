-- The day a bill that ends, like a car loan, has its last payment due; null
-- for one that goes on. After it the bill is due no more (domain/bills.ts), so
-- its money is free from then on.
ALTER TABLE bills ADD COLUMN IF NOT EXISTS last_due_on date;
