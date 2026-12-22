// The Chat screens the phone layout guard checks (guarded-screens.ts). Chat is
// hidden without an Anthropic key, so it is turned on by stand-ins (chat.ts):
// the full Chat page before the first question, with an answer and what
// Leeway remembers, and with the list of past conversations, then Ask Leeway on a screen of its own: the logo button
// in the corner, which every page leaves room for, and the box it opens with
// a conversation in it, or the list of them.

import { open, type Screen } from './screen'
import { openPast, pretendChatOn } from './chat'

/** A Chat screen, named for what it shows. */
const chatScreen = (name: string, more: Pick<Screen, 'before' | 'then'>): Screen => ({
  name: `/chat ${name}`,
  route: 'chat',
  path: () => '/chat',
  ...more,
})

/** Plan with Ask Leeway on, named for what it shows. */
const askScreen = (name: string, more: Pick<Screen, 'then'> = {}): Screen => ({
  name: `/plan ${name}`,
  route: 'plan',
  path: () => '/plan',
  before: (page) => pretendChatOn(page, true),
  ...more,
})

export const CHAT_SCREENS: Screen[] = [
  chatScreen('before the first question', { before: pretendChatOn }),
  chatScreen('with an answer and what Leeway remembers', {
    before: (page) => pretendChatOn(page, true),
    then: (page) => page.getByText('Leeway remembers 2 things').click(),
  }),
  chatScreen('with the list of conversations', {
    before: (page) => pretendChatOn(page, true),
    then: async (page) => void (await openPast(page)),
  }),
  askScreen('with the Ask Leeway button'),
  askScreen('asking Leeway in the box', {
    then: open('Ask Leeway', (page) => page.getByRole('dialog', { name: 'Ask Leeway' })),
  }),
  askScreen('with the list of conversations in the box', {
    then: async (page) => {
      await page.getByRole('button', { name: 'Ask Leeway' }).click()
      await openPast(page.getByRole('dialog', { name: 'Ask Leeway' }))
    },
  }),
]
