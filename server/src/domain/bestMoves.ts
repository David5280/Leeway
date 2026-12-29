// The money moves worth making outside the paycheck: selling investments to
// pay a dearer debt, keeping new purchases off a card that charges on them at
// once, ending a bank fee, asking for a quote on a cost that went up, a card
// with no yearly fee, moving the cards to a lower rate, filing taxes early for
// a refund that pays debt. Each is worked out
// where its own page has it; here they stand side by side, so the biggest one
// comes first.

import type { Db } from '../db/pool.js'
import type { IsoDate } from '../lib/dates.js'
import { readAvoidableFees, type AvoidableFee } from './avoidableFees.js'
import { readCardYearFees, type CardYearFee } from './cardYearFees.js'
import type { MonthsAhead } from './horizon/changedMonth.js'
import { COMMON_OFFER, moveDebt, type MovedDebt, type Offer } from './horizon/moveDebt.js'
import { readHorizon } from './horizon/read.js'
import { refundEarly, type RefundEarly } from './horizon/refundEarly.js'
import { sellToPay, worthSelling, type SoldToPay } from './horizon/sellToPay.js'
import { readOutsideRetirement, type OutsideRetirement } from './investments/outsideRetirement.js'
import { readPayWith, type ChargingCard, type FreeCard, type PayWith } from './payWith.js'
import type { Settings } from './settings.js'
import { readShopAround, type ShopAround } from './shopAround.js'
import { readNextRefund, type NextRefund } from './tax/lastRefund.js'

/** Less than this is not worth the owner's time. */
const LEAST_WORTH_CENTS = 5_000

interface Move {
  /** What it saves while the owner keeps to their budgets, or for a quote, what the cost went up by in a year. */
  worthCents: number
  /** Whether it waits on an offer, a quote, a change of card or a tax form; otherwise the owner can do it today. */
  takesAnOffer: boolean
}

export type BestMove = Move &
  (
    | ({ kind: 'sell_to_pay' } & Pick<OutsideRetirement, 'gainCents' | 'lossCountsBy'> & SoldToPay)
    | {
        kind: 'use_free_card'
        /** The cards to keep new purchases off, and what costs nothing instead. */
        charging: Pick<ChargingCard, 'accountId' | 'name'>[]
        free: Pick<FreeCard, 'accountId' | 'name'>[]
        checking: boolean
      }
    | ({ kind: 'stop_fee' } & Pick<AvoidableFee, 'accountId' | 'accountName' | 'count'> & {
          fee: AvoidableFee['kind']
        })
    | ({ kind: 'ask_for_quote'; cost: ShopAround['kind']; beforeMonthlyCents: number } & Pick<
        ShopAround,
        'key' | 'name' | 'modelLabel' | 'monthlyCents'
      >)
    | ({ kind: 'drop_card_fee' } & Pick<
        CardYearFee,
        'accountId' | 'accountName' | 'feeCents' | 'creditsCents' | 'nextOn'
      >)
    | ({ kind: 'lower_rate'; offer: Offer } & MovedDebt)
    | ({ kind: 'file_early' } & RefundEarly)
  )

export interface MoveSources extends OutsideRetirement {
  /** Null without a plan to look ahead from. */
  ahead: MonthsAhead | null
  returnPercent: number
  payWith: PayWith
  fees: AvoidableFee[]
  costs: ShopAround[]
  cards: CardYearFee[]
  /** Null without one to plan by, or once filing now gains nothing. */
  refund: NextRefund | null
  today: IsoDate
}

function sales({ ahead, investedCents, returnPercent, ...sources }: MoveSources): BestMove[] {
  // Someone who chose to pay only the minimums has already said no to this.
  if (!ahead || ahead.facts.minimumsOnly) return []
  const sold = sellToPay(ahead, investedCents, returnPercent)
  if (!sold || !worthSelling(sold)) return []
  return [
    {
      ...{ kind: 'sell_to_pay', worthCents: sold.savesCents, takesAnOffer: false },
      ...{ gainCents: sources.gainCents, lossCountsBy: sources.lossCountsBy },
      ...sold,
    },
  ]
}

const named = ({ accountId, name }: ChargingCard | FreeCard) => ({ accountId, name })

/** Paying another way, while a card that carries a balance charges on what is bought with it. */
function freeCards({
  payWith: { charging, free, checking, yearlyCents },
}: MoveSources): BestMove[] {
  if (free.length === 0 && !checking) return []
  return [
    {
      ...{ kind: 'use_free_card', worthCents: yearlyCents, takesAnOffer: false, checking },
      charging: charging.filter((card) => card.yearlyCents).map(named),
      free: free.map(named),
    },
  ]
}

/** Fees that still come; one that has stopped has nothing left to save. */
const feesToStop = ({ fees }: MoveSources): BestMove[] =>
  fees
    .filter((fee) => fee.still)
    .map(({ kind: fee, totalCents: worthCents, accountId, accountName, count }) => ({
      ...{ kind: 'stop_fee', worthCents, takesAnOffer: false, fee, accountId, accountName, count },
    }))

const quotes = ({ costs }: MoveSources): BestMove[] =>
  costs.flatMap(({ kind: cost, beforeMonthlyCents, monthlyCents, key, name, modelLabel }) => {
    if (beforeMonthlyCents === null) return []
    const worthCents = (monthlyCents - beforeMonthlyCents) * 12
    return [
      {
        ...{ kind: 'ask_for_quote', worthCents, takesAnOffer: true, cost, key, name, monthlyCents },
        ...{ beforeMonthlyCents, ...(modelLabel && { modelLabel }) },
      },
    ]
  })

/** A card whose yearly fee came to more than its credits gave back. */
const cardsToSwap = ({ cards }: MoveSources): BestMove[] =>
  cards.map(
    ({ costCents: worthCents, accountId, accountName, feeCents, creditsCents, nextOn }) => ({
      ...{ kind: 'drop_card_fee', worthCents, takesAnOffer: true, accountId, accountName },
      ...{ feeCents, creditsCents, nextOn },
    }),
  )

function transfers({ ahead }: MoveSources): BestMove[] {
  const moved = ahead && moveDebt(ahead.facts, ahead.choice, COMMON_OFFER)
  if (!moved) return []
  return [
    {
      ...{
        kind: 'lower_rate',
        worthCents: moved.savesCents,
        takesAnOffer: true,
        offer: COMMON_OFFER,
      },
      ...moved,
    },
  ]
}

/** Filing taxes early, while a refund like the last one would pay debt sooner. */
function refunds({ ahead, refund, today }: MoveSources): BestMove[] {
  const early = ahead && refund && refundEarly(ahead, refund, today)
  if (!early) return []
  return [{ kind: 'file_early', worthCents: early.savesCents, takesAnOffer: true, ...early }]
}

/** Every move worth making, those the owner can do today first, then the biggest. Pure. */
export const bestMovesOf = (sources: MoveSources): BestMove[] =>
  [sales, freeCards, feesToStop, quotes, cardsToSwap, transfers, refunds]
    .flatMap((movesOf) => movesOf(sources))
    .filter((move) => move.worthCents >= LEAST_WORTH_CENTS)
    .sort((a, b) => Number(a.takesAnOffer) - Number(b.takesAnOffer) || b.worthCents - a.worthCents)

export async function readBestMoves(
  db: Db,
  settings: Settings,
  today: IsoDate,
  now: Date,
): Promise<BestMove[]> {
  const [{ ahead }, outside, payWith, { fees }, costs, cards, refund] = await Promise.all([
    readHorizon(db, settings, today, now),
    readOutsideRetirement(db, today),
    readPayWith(db, today),
    readAvoidableFees(db, today),
    readShopAround(db, today),
    readCardYearFees(db, today),
    readNextRefund(db, today),
  ])
  const { returnPercent } = settings.retirement
  return bestMovesOf({
    ...{ ahead, ...outside, returnPercent, payWith, fees, costs, cards, refund, today },
  })
}
