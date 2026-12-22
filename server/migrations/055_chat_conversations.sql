-- One list of conversations in Chat. Until now a question asked outside any
-- topic was a quick question, in one long log of its own (topic_id null).
-- Every question now belongs to a conversation, which starts by itself and
-- is named after its first question, so the quick questions kept so far are
-- sorted into conversations too. No message is deleted or changed.

-- A quick question asked 30 minutes or more after the message before it
-- started a new sitting, as Chat counted them (CONVERSATION_BREAK_MS). Each
-- sitting becomes a conversation, from its first message.
WITH quick AS (
  SELECT id, role, text, created_at,
    created_at - lag(created_at) OVER (ORDER BY id) AS since_last
  FROM chat_messages
  WHERE topic_id IS NULL
), numbered AS (
  SELECT id, role, text, created_at,
    count(*) FILTER (
      WHERE since_last IS NULL OR (role = 'user' AND since_last >= interval '30 minutes')
    ) OVER (ORDER BY id) AS sitting
  FROM quick
), sittings AS MATERIALIZED (
  -- Its first question on one line. MATERIALIZED, so each id is made once.
  SELECT sitting, gen_random_uuid() AS id, min(created_at) AS started_at,
    btrim(regexp_replace(
      (array_agg(text ORDER BY id) FILTER (WHERE role = 'user'))[1], '\s+', ' ', 'g'
    )) AS question
  FROM numbered
  GROUP BY sitting
), started AS (
  -- Named as conversationTitle names one: whole, or cut at a word to 60 characters.
  INSERT INTO chat_topics (id, title, created_at)
  SELECT id,
    CASE
      WHEN coalesce(question, '') = '' THEN 'Conversation'
      WHEN char_length(question) <= 60 THEN question
      ELSE regexp_replace(left(question, 59), ' [^ ]*$', '') || '…'
    END,
    started_at
  FROM sittings
)
UPDATE chat_messages message
SET topic_id = sittings.id
FROM numbered JOIN sittings USING (sitting)
WHERE message.id = numbered.id;

-- Fails, undoing all of this, if any message was left without a conversation.
ALTER TABLE chat_messages ALTER COLUMN topic_id SET NOT NULL;

-- A topic was a conversation the owner chose to keep. Now every one is kept.
ALTER TABLE chat_topics RENAME TO chat_conversations;
ALTER TABLE chat_messages RENAME COLUMN topic_id TO conversation_id;
ALTER INDEX chat_messages_topic_idx RENAME TO chat_messages_conversation_idx;
ALTER INDEX chat_topics_pkey RENAME TO chat_conversations_pkey;
ALTER TABLE chat_conversations
  RENAME CONSTRAINT chat_topics_title_check TO chat_conversations_title_check;
ALTER TABLE chat_messages
  RENAME CONSTRAINT chat_messages_topic_id_fkey TO chat_messages_conversation_id_fkey;
