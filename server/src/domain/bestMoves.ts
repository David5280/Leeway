// The money moves worth making outside the paycheck: selling investments to
// pay a dearer debt, ending a bank fee, asking for a quote on a cost that went
// up, a card with no yearly fee, moving the cards to a lower rate. Each is worked out where its own page
// has it; here they stand side by side, so the biggest one comes first.

import type { Db } from '../db/pool.js'
import type { IsoDate } from '../lib/dates.js'
import { readAvoidableFees, type AvoidableFee } from './avoidableFees.js'
import { readCardYearFees, type CardYearFee } from './cardYearFees.js'
import type { MonthsAhead } from './horizon/changedMonth.js'
import { COMMON_OFFER, moveDebt, type MovedDebt, type Offer } from './horizon/moveDebt.js'
import { readHorizon } from './horizon/read.js'
import { sellToPay, worthSelling, type SoldToPay } from './horizon/sellToPay.js'
import { readOutsideRetirement } from './investments/outsideRetirement.js'
import type { Settings } from './settings.js'
import { readShopAround, type ShopAround } from './shopAround.js'

/** Less than this is not worth the owner's time. */
const LEAST_WORTH_CENTS = 5_000

interface Move {
  /** What it saves while the owner keeps to their budgets, or for a quote, what the cost went up by in a year. */
  worthCents: number
  /** Whether it waits on an offer, a quote or a change of card; otherwise the owner can do it today. */
  takesAnOffer: boolean
}

export type BestMove = Move &
  (
    | ({ kind: 'sell_to_pay'; gainCents: number | null } & SoldToPay)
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
  )

export interface MoveSources {
  /** Null without a plan to look ahead from. */
  ahead: MonthsAhead | null
  investedCents: number
  gainCents: number | null
  returnPercent: number
  fees: AvoidableFee[]
  costs: ShopAround[]
  cards: CardYearFee[]
}

function sales({ ahead, investedCents, gainCents, returnPercent }: MoveSources): BestMove[] {
  // Someone who chose to pay only the minimums has already said no to this.
  if (!ahead || ahead.facts.minimumsOnly) return []
  const sold = sellToPay(ahead, investedCents, returnPercent)
  if (!sold || !worthSelling(sold)) return []
  return [
    { kind: 'sell_to_pay', worthCents: sold.savesCents, takesAnOffer: false, gainCents, ...sold },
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

/** Every move worth making, those the owner can do today first, then the biggest. Pure. */
export const bestMovesOf = (sources: MoveSources): BestMove[] =>
  [sales, feesToStop, quotes, cardsToSwap, transfers]
    .flatMap((movesOf) => movesOf(sources))
    .filter((move) => move.worthCents >= LEAST_WORTH_CENTS)
    .sort((a, b) => Number(a.takesAnOffer) - Number(b.takesAnOffer) || b.worthCents - a.worthCents)

export async function readBestMoves(
  db: Db,
  settings: Settings,
  today: IsoDate,
  now: Date,
): Promise<BestMove[]> {
  const [{ ahead }, outside, { fees }, costs, cards] = await Promise.all([
    readHorizon(db, settings, today, now),
    readOutsideRetirement(db, today),
    readAvoidableFees(db, today),
    readShopAround(db, today),
    readCardYearFees(db, today),
  ])
  const { returnPercent } = settings.retirement
  return bestMovesOf({ ahead, ...outside, returnPercent, fees, costs, cards })
}
