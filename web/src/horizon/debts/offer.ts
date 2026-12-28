// An offer to move a debt to a lower rate, as the owner types it, and a few
// examples to start from. What each comes to is worked out by moveDebt. Pure.

import { COMMON_OFFER, type Offer } from '../../../../server/src/domain/horizon/moveDebt'

/** An offer as its three boxes hold it: percents, and months left empty for a rate that stays. */
export interface OfferText {
  rate: string
  months: string
  fee: string
}

export interface Example extends OfferText {
  name: string
  about: string
}

const BPS_IN_PERCENT = 100

/** An offer as its boxes would hold it. */
const textOf = ({ aprBps, months, feeBps }: Offer): OfferText => ({
  rate: `${aprBps / BPS_IN_PERCENT}`,
  months: `${months ?? ''}`,
  fee: `${feeBps / BPS_IN_PERCENT}`,
})

/** Kinds of offer often seen, not ones the owner has: no company, and each can be typed over. */
export const EXAMPLES: Example[] = [
  { name: '0% for 15 months', about: '3% fee', ...textOf(COMMON_OFFER) },
  { name: '0% for 21 months', about: '5% fee', rate: '0', months: '21', fee: '5' },
  { name: 'A loan at 12%', about: 'no fee', rate: '12', months: '', fee: '0' },
]

/** A percent typed, in basis points; null unless it is a number from 0 to 100. */
function bpsOf(text: string): number | null {
  const percent = Number(text.trim().replace('%', '').replace(',', '.'))
  if (text.trim() === '' || !(percent >= 0 && percent <= 100)) return null
  return Math.round(percent * BPS_IN_PERCENT)
}

/** The offer typed; null while a box holds something else. */
export function offerOf({ rate, months, fee }: OfferText): Offer | null {
  const [aprBps, feeBps] = [bpsOf(rate), bpsOf(fee || '0')]
  const lasts = months.trim() === '' ? null : Number(months)
  if (aprBps === null || feeBps === null) return null
  if (lasts !== null && !(Number.isInteger(lasts) && lasts > 0)) return null
  return { aprBps, feeBps, months: lasts }
}

/** Whether the boxes hold this example as it came. */
export const isExample = (typed: OfferText, { rate, months, fee }: Example): boolean =>
  typed.rate === rate && typed.months === months && typed.fee === fee
