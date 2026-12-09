// What the transaction list is narrowed to: a search, a date range, a
// category, an account, a tag and a merchant. All but the search live in the
// address (?range=, ?category=, ?account=, ?tag=, ?merchant=), so other screens can
// link straight to them and a reload or Back keeps them. A leak alert links
// to one merchant's charges that way: ?merchant= is one of its charges, and
// ?merchantName= the name its chip shows. A search looks back over all time
// unless a date range was picked, so an older charge is never hidden behind
// the default of This period; the dates chip says All meanwhile.

import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { Input } from '../../api/client'
import { useDebounced } from '../../lib/useDebounced'
import { parseRange, rangeParam, rangeStart, type Range } from './filters'

/** How many transactions load at first, and how many more each "Show more" adds. */
export const PAGE = 100
/** The server returns at most this many at once; past it, search or filter instead. */
export const MAX_SHOWN = 500
/** The category filter's value for transactions that still need a category. */
export const UNCATEGORIZED = 'uncategorized'

/** The filters kept in the address, and the merchant's name for its chip. */
type AddressFilter = 'category' | 'account' | 'tag' | 'range' | 'merchant' | 'merchantName'

/**
 * Filters kept in the address, replaced in place so Back leaves the screen.
 * One update sets any of them at once, since two quick updates in a row
 * would each start from the same old address.
 */
function useAddressFilters() {
  const [params, setParams] = useSearchParams()
  const set = (changes: Partial<Record<AddressFilter, string | null>>) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        for (const [name, id] of Object.entries(changes)) {
          if (id) next.set(name, id)
          else next.delete(name)
        }
        return next
      },
      { replace: true },
    )
  const range = params.get('range')
  return {
    category: params.get('category'),
    account: params.get('account'),
    tag: params.get('tag'),
    range: parseRange(range),
    /** Whether the address names a range it knows, rather than leaving the default. */
    rangePicked: parseRange(range) === range,
    merchant: params.get('merchant'),
    merchantName: params.get('merchantName'),
    set,
  }
}

export function useActivityFilters({
  periodStart,
  timeZone,
}: {
  /** When the budget period starts, once known; "This period" waits for it. */
  periodStart: string | undefined
  timeZone: string
}) {
  const [search, setSearchText] = useState('')
  const address = useAddressFilters()
  const categoryId = address.category
  const accountId = address.account
  const tag = address.tag
  const merchantId = address.merchant
  const [limit, setLimit] = useState(PAGE)
  const query = useDebounced(search.trim())
  // A search under the default range looks back over all time.
  const range = query && !address.rangePicked ? 'all' : address.range

  // Any change of filter starts again from the first page.
  const restart =
    <T>(set: (value: T) => void) =>
    (value: T) => {
      set(value)
      setLimit(PAGE)
    }

  const input: Input<'list_transactions'> = {
    search: query || undefined,
    categoryId: categoryId ?? undefined,
    accountId: accountId ?? undefined,
    tag: tag ?? undefined,
    sameMerchantAs: merchantId ?? undefined,
    start: rangeStart(range, periodStart, timeZone),
    // Transactions left out of totals are still listed, marked, so they can be put back.
    includeExcluded: true,
    limit,
  }

  return {
    search,
    range,
    categoryId,
    accountId,
    tag,
    /** The merchant the list is narrowed to, by one of its charges, and the name it shows as. */
    merchant: merchantId ? { id: merchantId, name: address.merchantName } : null,
    limit,
    input,
    /** "This period" cannot be asked for until the period's start is known. */
    ready: range !== 'period' || periodStart !== undefined,
    /** Whether anything narrows the list, so an empty list says "Nothing matches". */
    filtered: Boolean(query || categoryId || accountId || tag || merchantId || range !== 'all'),
    setSearch: restart(setSearchText),
    // This period picked during a search is written out, so the search narrows to it.
    setRange: restart((value: Range) =>
      address.set({ range: query && value === 'period' ? value : rangeParam(value) }),
    ),
    setCategoryId: restart((category: string | null) => address.set({ category })),
    setAccountId: restart((account: string | null) => address.set({ account })),
    setTag: restart((tag: string | null) => address.set({ tag })),
    clearMerchant: restart<void>(() => address.set({ merchant: null, merchantName: null })),
    showMore: () => setLimit((shown) => Math.min(MAX_SHOWN, shown + PAGE)),
    clear: () => {
      setSearchText('')
      address.set({
        category: null,
        account: null,
        tag: null,
        merchant: null,
        merchantName: null,
        range: rangeParam('all'),
      })
      setLimit(PAGE)
    },
  }
}

export type ActivityFilters = ReturnType<typeof useActivityFilters>
