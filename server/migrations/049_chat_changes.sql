-- Changes Chat offered the owner, made only when they tap to make one. The
-- change runs exactly as stored here, so what the owner was shown (the
-- title and lines, built when it was offered) is what happens.
--
-- message_id is the answer it was offered in, set once that answer is kept;
-- a change whose answer was never kept is deleted when the question ends.
CREATE TABLE chat_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id bigint REFERENCES chat_messages (id) ON DELETE CASCADE,
  action text NOT NULL,
  input jsonb NOT NULL,
  title text NOT NULL,
  lines jsonb NOT NULL,
  status text NOT NULL DEFAULT 'offered' CHECK (status IN ('offered', 'made', 'declined')),
  created_at timestamptz NOT NULL,
  settled_at timestamptz
);

CREATE INDEX chat_changes_message_id ON chat_changes (message_id);
