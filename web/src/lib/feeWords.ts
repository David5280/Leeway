// What each bank fee nobody has to pay is called, and how to stop it.

import type { FeeKind } from '../../../server/src/domain/avoidableFees'

export const FEE_WORDS: Record<FeeKind, { name: string; stop: string }> = {
  monthly: {
    name: 'Monthly charge',
    stop: 'Close the account, or ask the bank what waives it.',
  },
  late: {
    name: 'Late fees',
    stop: 'Autopay for the minimum ends these, and banks often give one back if you ask.',
  },
  overdraft: {
    name: 'Overdrafts',
    stop: 'Ask the bank to decline a purchase that goes past your balance.',
  },
  atm: { name: 'Other banks’ ATMs', stop: 'Use your own bank’s, or get cash back at a store.' },
  foreign: { name: 'Fees abroad', stop: 'Pay with a card that has no foreign fee.' },
}
