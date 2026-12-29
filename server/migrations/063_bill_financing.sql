-- What the owner says a bill pays off: a loan, a lease, or neither. Null until
-- they say, when its name is all there is to go by (domain/billFinancing.ts).
ALTER TABLE bills ADD COLUMN IF NOT EXISTS financing text
  CHECK (financing IN ('loan', 'lease', 'neither'));
