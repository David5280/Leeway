// The transactions the filters match, loading, failed or empty said in place,
// and the sheet a row opens, where its category, rule, note and the rest are
// changed. Both Activity pages, the current one and the rebuilt one, show it.

import { useMemo, useState, type RefObject } from 'react'
import type { Category, Output, Transaction } from '../../api/client'
import { useAction } from '../../api/hooks'
import { SkeletonRows } from '../../components/design/Skeleton'
import { ErrorNote } from '../../components/ui'
import { ActivityList, rowAfter } from './ActivityList'
import { TransactionSheet } from './TransactionSheet'
import { MAX_SHOWN, type ActivityFilters } from './useActivityFilters'

export function TransactionList({
  filters,
  categories,
  heading,
}: {
  filters: ActivityFilters
  categories: Category[]
  /** Where focus lands when nothing nearer is left. */
  heading: RefObject<HTMLHeadingElement | null>
}) {
  const [opened, setOpened] = useState<Transaction | null>(null)
  // The rows after the one opened, for focus to land on if it leaves the list.
  const [following, setFollowing] = useState<string[]>([])
  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])
  const list = useAction('list_transactions', filters.input, {
    enabled: filters.ready,
    // Keep the old list on screen while a new search loads, so it does not flash.
    placeholderData: (previous) => previous,
  })
  return (
    <>
      <section className="act-list" aria-label="Transaction list" aria-busy={list.isFetching}>
        {list.isPending && <SkeletonRows label="Loading transactions" />}
        {list.isError && (
          <div className="act-state">
            <ErrorNote error={list.error} />
            <button type="button" className="btn" onClick={() => void list.refetch()}>
              Try again
            </button>
          </div>
        )}
        {list.data && (
          <ListBody
            result={list.data}
            filters={filters}
            categories={byId}
            onOpen={(tx) => {
              const shown = list.data.transactions
              const at = shown.findIndex((row) => row.id === tx.id)
              setFollowing(shown.slice(at + 1).map((row) => row.id))
              setOpened(tx)
            }}
          />
        )}
      </section>
      {opened && (
        <TransactionSheet
          key={opened.id}
          initial={opened}
          categories={categories}
          onOpen={setOpened}
          onClose={() => setOpened(null)}
          focusOnClose={() => rowAfter(following, heading.current)}
        />
      )}
    </>
  )
}

/** The list, or what to say when it is empty, and the way to older ones. */
function ListBody({
  result,
  filters,
  categories,
  onOpen,
}: {
  result: Output<'list_transactions'>
  filters: ActivityFilters
  categories: Map<string, Category>
  onOpen: (tx: Transaction) => void
}) {
  if (result.transactions.length === 0) {
    return filters.filtered ? (
      <div className="act-state">
        <p className="empty">Nothing matches these filters.</p>
        <button type="button" className="btn" onClick={filters.clear}>
          Clear filters
        </button>
      </div>
    ) : (
      <div className="act-state">
        <p className="empty">
          No transactions yet. Connect a bank, import a file, or add one by hand with the + button.
        </p>
      </div>
    )
  }
  const hasMore = result.total > result.transactions.length
  return (
    <>
      <ActivityList
        transactions={result.transactions}
        categories={categories}
        complete={!hasMore}
        onOpen={onOpen}
      />
      {hasMore && (
        <div className="act-more">
          {filters.limit < MAX_SHOWN ? (
            <button type="button" className="btn" onClick={filters.showMore}>
              Show more
            </button>
          ) : (
            <span className="small muted">
              Showing the newest {MAX_SHOWN}. Search or filter to find older ones.
            </span>
          )}
        </div>
      )}
    </>
  )
}
