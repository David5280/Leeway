// Chat's limits that the app uses too, on their own so the app can read them
// without loading the server's database code: the owner's rules for Chat (few
// and short, so they add little to each question), a conversation's name (as
// migration 052 allows) and how long a conversation goes on.

export const CHAT_RULES_MAX = 10
export const CHAT_RULE_MAX_LENGTH = 200
export const CONVERSATION_TITLE_MAX = 60

/**
 * After this long with nothing asked, in milliseconds, a conversation is
 * over: the next question starts a new one, unless the owner opens it again.
 */
export const CONVERSATION_BREAK_MS = 30 * 60_000
