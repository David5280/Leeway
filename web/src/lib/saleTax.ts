// What selling investments at a loss can mean at tax time, in one sentence
// wherever such a sale is suggested. Pure.

import type { Output } from '../api/client'

/** Empty unless they are down on what was paid. */
export const lossTaxWords = (
  { lossCountsBy }: Pick<Output<'get_invested_beside_debt'>, 'lossCountsBy'>,
  date: (iso: string) => string,
): string =>
  lossCountsBy ? `Sold by ${date(lossCountsBy)}, a loss can lower this year’s taxes.` : ''
