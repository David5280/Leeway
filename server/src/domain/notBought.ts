// Money paid because of a debt or an account, not to buy something: card
// interest, bank fees and loan payments. What looks at how the owner shops
// leaves it out, since it is owed whatever the season. Pure.

import type { PastTransaction } from './recurringSeries.js'

/** The bank's own codes for it. */
const CODES = new Set(['BANK_FEES', 'LOAN_PAYMENTS'])

export const notBought = ({
  providerCategoryPrimary,
}: Pick<PastTransaction, 'providerCategoryPrimary'>): boolean =>
  CODES.has(providerCategoryPrimary ?? '')
