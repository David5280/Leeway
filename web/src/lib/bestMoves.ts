// The best money moves outside the paycheck (get_best_moves), in words: what
// to do, why, and what its amount means. Home says them the same in both
// looks. Pure.

import { listed, plural } from '../../../server/src/lib/words'
import type { Output } from '../api/client'
import { paths } from '../routes'
import { FEE_WORDS } from './feeWords'
import { freeWays } from './payWith'
import { lossTaxWords } from './saleTax'
import { ownChangeText } from './shopping'

export type BestMove = Output<'get_best_moves'>[number]
type MoveOf<K extends BestMove['kind']> = Extract<BestMove, { kind: K }>
type Money = (cents: number) => string

/** How amounts and days are written for this owner. */
export interface Say {
  money: Money
  date: (iso: string) => string
}

export interface MoveWords {
  name: string
  /** Why, in a line or two. */
  about: string
  /** What the amount beside it is. */
  worth: string
  /** The page that has the rest of it. */
  to: string
}

/** One entry for each kind, so a new kind without words does not compile. */
type ByKind<Result> = { [K in BestMove['kind']]: (move: MoveOf<K>, say: Say) => Result }

/** The entry for this move's own kind. TypeScript can't pair the two by itself. */
export const forMove = <Result>(by: ByKind<Result>, move: BestMove, say: Say): Result =>
  (by[move.kind] as (move: BestMove, say: Say) => Result)(move, say)

/** "$80 to $170", what money left invested might earn. */
export const rangeOf = ({ low, high }: MoveOf<'sell_to_pay'>['grows'], money: Money) =>
  `${money(low)} to ${money(high)}`

/** "0% for 15 months, for a 3% fee". */
const offerWords = ({ offer }: MoveOf<'lower_rate'>) =>
  `${offer.aprBps / 100}% for ${offer.months} months, for a ${offer.feeBps / 100}% fee`

/** What a refund does to the debt's end; nothing when it is less than a month. */
const refundEnds = ({ months, monthsWith }: MoveOf<'file_early'>) =>
  months > monthsWith &&
  `One like it, put to your debt, ends it ${plural(months - monthsWith, 'month')} sooner.`

/** Why it may differ: a large sum from outside is taxed if it came out of a retirement account. */
const refundDoubt = (taxed: MoveOf<'file_early'>['mayBeTaxed'], { money, date }: Say) =>
  taxed
    ? `If the ${money(taxed.amountCents)} that came in ${date(taxed.cameOn)} was from a retirement account, tax on it could shrink the refund or leave you owing.`
    : 'It may be more or less this time.'

const WORDS: ByKind<MoveWords> = {
  sell_to_pay: ({ paidCents, grows, asUsual, lossCountsBy }, { money, date }) => ({
    name: 'Pay debt with your investments',
    about: [
      `Sell ${money(paidCents)} of them, retirement aside. Kept that long, it might earn ${rangeOf(grows, money)}.`,
      asUsual &&
        `If spending stays as it is, the debt lasts longer: ${money(asUsual.savesCents)} saved, beside ${rangeOf(asUsual.grows, money)}.`,
      lossTaxWords({ lossCountsBy }, date),
    ]
      .filter(Boolean)
      .join(' '),
    worth: 'less interest on your budgets',
    to: paths.cardPayoff(),
  }),
  use_free_card: (move) => {
    const carries = move.charging.length === 1 ? 'It carries' : 'They carry'
    return {
      name: `Keep new purchases off ${listed(move.charging.map((card) => card.name))}`,
      about: `${carries} a balance, and most cards then charge interest from the day you buy. Use ${freeWays(move)} for now.`,
      worth: 'a year at least',
      to: paths.cardPayoff(),
    }
  },
  stop_fee: ({ fee, accountId, accountName }) => ({
    name: `${FEE_WORDS[fee].name}, ${accountName}`,
    about: FEE_WORDS[fee].stop,
    worth: 'a year',
    to: paths.account(accountId),
  }),
  ask_for_quote: ({ cost, name, monthlyCents, beforeMonthlyCents }, { money }) => ({
    name: `Get quotes for your ${cost}`,
    about: `${name} is ${money(monthlyCents)} a month, up from ${money(beforeMonthlyCents)} about a year ago. ${ownChangeText(cost)} A quote is free.`,
    worth: 'more a year',
    to: paths.bills(),
  }),
  drop_card_fee: ({ accountName, feeCents, creditsCents, nextOn }, { money, date }) => ({
    name: `Drop the yearly fee on ${accountName}`,
    about: `Its ${money(feeCents)} fee comes around ${date(nextOn)}, and it gave back ${money(creditsCents)} in credits this past year. If its points and perks aren't worth the rest to you, ask the bank to change it.`,
    worth: 'a year after credits',
    to: paths.cardPayoff(),
  }),
  lower_rate: (move) => ({
    name: 'Move your cards to a lower rate',
    about: `What a card at ${offerWords(move)}, would save.`,
    worth: 'if you qualify',
    to: paths.cardPayoff(),
  }),
  file_early: (move, { money, date }) => ({
    name: 'File your taxes early',
    about: [
      `Your last refund, ${money(move.refundCents)}, came ${date(move.cameOn)}. File online once every W-2 is in, and the next could land around ${date(move.soonOn)}.`,
      refundEnds(move),
      refundDoubt(move.mayBeTaxed, { money, date }),
    ]
      .filter(Boolean)
      .join(' '),
    worth: 'less interest',
    to: paths.cardPayoff(),
  }),
}

export const moveWords = (move: BestMove, say: Say): MoveWords => forMove(WORDS, move, say)

/** What the amount is, as a sentence of its own: "A year." */
export const worthSentence = ({ worth }: MoveWords): string =>
  `${worth.charAt(0).toUpperCase()}${worth.slice(1)}.`
