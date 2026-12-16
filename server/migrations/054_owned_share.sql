-- How much of a home, vehicle or other thing entered by hand is the owner's,
-- in percent: 100 unless they own it with someone else, like a quarter of a
-- house owned with family. Net worth and equity count that share of its value
-- and the same share of any loan tied to it (domain/ownedShare.ts), so the
-- loan keeps no share of its own.
ALTER TABLE accounts
  ADD COLUMN IF NOT EXISTS owned_percent smallint NOT NULL DEFAULT 100
  CHECK (owned_percent BETWEEN 1 AND 100);
