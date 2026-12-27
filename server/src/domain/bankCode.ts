// The bank's own code for a transaction (one of Plaid's categories). It gives a
// broad one ("FOOD_AND_DRINK") and most often a finer one that begins with it
// ("FOOD_AND_DRINK_COFFEE"). Pure.

/** The codes a transaction came with. */
interface Coded {
  providerCategoryPrimary?: string | null
  providerCategoryDetailed?: string | null
}

/** The finest code the bank gave, or an empty string without one. */
export const bankCodeOf = (tx: Coded): string =>
  tx.providerCategoryDetailed ?? tx.providerCategoryPrimary ?? ''

/** Whether a code is this one or a finer one of it: "TRAVEL" holds "TRAVEL_FLIGHTS". */
export const isUnder = (code: string, broad: string): boolean =>
  code === broad || code.startsWith(`${broad}_`)
