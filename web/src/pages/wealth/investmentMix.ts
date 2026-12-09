// The investment mix as Wealth draws it: each kind of asset the server sorted
// holdings into (get_investments' totals.mix), with its name and color for
// the strip, and the line on top that says what the mix comes to. Pure.

import type { Output } from '../../api/client'
import type { StripPart } from '../../components/charts/ShareStrip'
import { shareText } from '../../lib/money'
import { CATEGORY_COLORS } from '../../lib/theme'

export type MixPart = NonNullable<Output<'get_investments'>['totals']>['mix'][number]
type AssetClass = MixPart['assetClass']

/** Each kind's name in the rows, the phrase it takes in a sentence, and its color. */
const KINDS: Record<AssetClass, { label: string; phrase: string; color: string }> = {
  us_stocks: { label: 'US stock funds', phrase: 'US stock funds', color: CATEGORY_COLORS[0][1] },
  international_stocks: {
    label: 'International stock funds',
    phrase: 'international stock funds',
    color: CATEGORY_COLORS[2][1],
  },
  single_stocks: { label: 'Single stocks', phrase: 'single stocks', color: CATEGORY_COLORS[4][1] },
  mixed: {
    label: 'Target-date and balanced funds',
    phrase: 'target-date and balanced funds',
    color: CATEGORY_COLORS[6][1],
  },
  bonds: { label: 'Bonds', phrase: 'bonds', color: CATEGORY_COLORS[5][1] },
  cash: { label: 'Cash', phrase: 'cash', color: CATEGORY_COLORS[3][1] },
  crypto: { label: 'Crypto', phrase: 'crypto', color: CATEGORY_COLORS[1][1] },
  other: { label: 'Other', phrase: 'other holdings', color: CATEGORY_COLORS[7][1] },
}

/** Kinds that are all stocks, so a mix of only these holds no bonds or cash. */
const STOCKS: readonly AssetClass[] = ['us_stocks', 'international_stocks', 'single_stocks']

/** The mix as strip parts, largest first as the server sends it. */
export function mixParts(mix: readonly MixPart[]): StripPart[] {
  return mix.map((part) => ({
    key: part.assetClass,
    label: KINDS[part.assetClass].label,
    cents: part.valueCents,
    color: KINDS[part.assetClass].color,
    part: part.percent / 100,
  }))
}

/** A part's share in words; one that rounds to nothing reads "<1%", as its row does. */
const share = (part: MixPart) => shareText(part.percent / 100)

/** Where most of it sits, and the next biggest kind when there is one. */
export function mixLead(mix: readonly MixPart[]): string {
  const [first, second] = mix
  const lead = `${share(first!)} in ${KINDS[first!.assetClass].phrase}`
  return second ? `${lead} and ${share(second)} in ${KINDS[second.assetClass].phrase}` : lead
}

/**
 * The one thing worth knowing beyond the lead: how single stocks are doing
 * against what was paid, or that nothing sits in bonds or cash.
 */
export function mixNote(mix: readonly MixPart[]): string | null {
  const single = mix.find((part) => part.assetClass === 'single_stocks')
  const change = single?.gain?.percent
  if (single && change) {
    const way = change < 0 ? 'down' : 'up'
    return `Single stocks are ${share(single)} of it, ${way} ${Math.abs(change)}% on what you paid.`
  }
  if (mix.every((part) => STOCKS.includes(part.assetClass))) {
    return 'All of it is in stocks, with none in bonds or cash.'
  }
  return null
}
