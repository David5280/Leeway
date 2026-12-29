-- The day the owner said they cancelled a repeating charge, so one that comes
-- again after it can be told. Null for one only dismissed.
ALTER TABLE dismissed_recurring ADD COLUMN IF NOT EXISTS cancelled_on date;
