-- Topic chats: conversations the owner names, pins and comes back to, like
-- "Saving for the wedding". A question asked outside any topic (topic_id
-- null) is a quick question, answered fresh with no history, so an old
-- answer can't steer a new one.
--
-- When a topic was last used is not kept here: it is its newest message's
-- time (topics.ts), so there is one place it lives.
CREATE TABLE chat_topics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 60),
  pinned boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Deleting a topic deletes its messages, and with them the changes they offered.
ALTER TABLE chat_messages
  ADD COLUMN topic_id uuid REFERENCES chat_topics (id) ON DELETE CASCADE;
-- Reading one topic's messages, newest first.
CREATE INDEX chat_messages_topic_idx ON chat_messages (topic_id, id);
