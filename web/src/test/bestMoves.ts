// The best moves outside the paycheck, one of each kind (the card fee apart), as get_best_moves
// gives them. Every name and amount is made up.

import { COMMON_OFFER } from '../../../server/src/domain/horizon/moveDebt'
import type { BestMove } from '../lib/bestMoves'

export const SELL: BestMove = {
  ...{ kind: 'sell_to_pay', takesAnOffer: false, worthCents: 60_000 },
  ...{ gainCents: null, lossCountsBy: null },
  ...{ paidCents: 100_000, savesCents: 60_000, months: 24, monthsPaid: 18 },
  grows: { low: 8_000, mid: 12_000, high: 17_000 },
  asUsual: {
    ...{ savesCents: 90_000, months: 36, monthsPaid: 27 },
    grows: { low: 12_000, mid: 19_000, high: 26_000 },
  },
}
export const FREE_CARD: BestMove = {
  ...{ kind: 'use_free_card', takesAnOffer: false, worthCents: 12_000, checking: true },
  charging: [{ accountId: 'c2', name: 'Old Card' }],
  free: [{ accountId: 'c4', name: 'Paid Card' }],
}
export const FEE: BestMove = {
  ...{ kind: 'stop_fee', takesAnOffer: false, worthCents: 14_400, fee: 'monthly', count: 12 },
  ...{ accountId: 'a1', accountName: 'Old Checking' },
}
export const QUOTE: BestMove = {
  ...{ kind: 'ask_for_quote', takesAnOffer: true, worthCents: 48_000, cost: 'insurance' },
  ...{ key: 'acme', name: 'Acme Insurance', monthlyCents: 20_000, beforeMonthlyCents: 16_000 },
}
export const CARD_FEE: BestMove = {
  ...{ kind: 'drop_card_fee', takesAnOffer: true, worthCents: 25_000, nextOn: '2027-04-09' },
  ...{ accountId: 'c1', accountName: 'Acme Travel Card', feeCents: 37_000, creditsCents: 12_000 },
}
export const TRANSFER: BestMove = {
  ...{ kind: 'lower_rate', takesAnOffer: true, worthCents: 20_000, savesCents: 20_000 },
  ...{ offer: COMMON_OFFER, movedCents: 300_000 },
  stay: { months: 12, costCents: 29_000 },
  move: { months: 12, costCents: 9_000, feeCents: 9_000 },
}
export const REFUND: BestMove = {
  ...{ kind: 'file_early', takesAnOffer: true, worthCents: 9_000, savesCents: 9_000 },
  ...{ refundCents: 140_000, cameOn: '2026-04-20', usualOn: '2027-04-20', soonOn: '2027-02-22' },
  ...{ lateInterestCents: 41_000, soonInterestCents: 32_000, months: 14, monthsWith: 11 },
  mayBeTaxed: null,
}

export const BEST_MOVES: BestMove[] = [SELL, FEE, QUOTE, TRANSFER]
