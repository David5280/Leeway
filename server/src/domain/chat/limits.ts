// Chat's size limits that the app shows too, on their own so the app can
// read them without loading the server's database code: the owner's rules
// for Chat (few and short, so they add little to each question) and a
// topic's name (as migration 052 allows).

export const CHAT_RULES_MAX = 10
export const CHAT_RULE_MAX_LENGTH = 200
export const TOPIC_TITLE_MAX = 60
