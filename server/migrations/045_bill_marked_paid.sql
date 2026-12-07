-- The day the owner said a bill was paid (mark_bill_paid), for a payment
-- Leeway cannot see: a bill with no match text, or one paid some other way.
-- It counts as the bill's latest payment when nothing newer matched. Null
-- when the owner never marked it.
ALTER TABLE bills ADD COLUMN marked_paid_on date;
