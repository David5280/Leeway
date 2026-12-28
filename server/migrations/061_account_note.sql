-- The owner's own words about an account, such as where its money came from:
-- an old 401(k) rolled over keeps nothing of the name it had.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS note text CHECK (char_length(note) <= 120);
