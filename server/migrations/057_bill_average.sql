-- What one of a bill's payments comes to on average over a year, for a bill
-- that swings with the season, like heating; null for one that does not. The
-- amount says what the next one is likely to be, and this what a year of them
-- costs (domain/bills.ts), so a winter bill never stands for the whole year.
ALTER TABLE bills ADD COLUMN IF NOT EXISTS average_cents integer CHECK (average_cents > 0);
