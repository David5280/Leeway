-- Tags: the owner's own labels on a transaction, like "vacation" or "wedding",
-- that cut across categories. A tag is only its words, kept on the
-- transaction it labels (tags.ts), so there is no list of tags to keep in step:
-- the tags in use are the ones on transactions.
ALTER TABLE transactions ADD COLUMN tags text[] NOT NULL DEFAULT '{}';
-- Finding a tag's transactions (the Activity filter, tag totals).
CREATE INDEX transactions_tags_idx ON transactions USING gin (tags);

-- A charge set aside when its account came back keeps its tags, to put back
-- on the charge it becomes (heldCharges.ts), as it keeps its note.
ALTER TABLE held_charges ADD COLUMN tags text[] NOT NULL DEFAULT '{}';
