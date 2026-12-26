// The transactions that make up a trip, newest first, each opening its sheet.

import { useState } from 'react'
import type { Transaction, TripDetail } from '../../api/client'
import { useAction } from '../../api/hooks'
import { Card } from '../../components/design/Card'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { shortDate } from '../../lib/format'
import { TransactionSheet } from '../transactions/TransactionSheet'

export function TripTransactions({ trip }: { trip: TripDetail }) {
  const { settings } = useApp()
  const categories = useAction('list_categories').data ?? []
  const [opened, setOpened] = useState<Transaction | null>(null)
  return (
    <>
      <Card static="list" label="Transactions" className="stack-sm">
        <h2>Transactions</h2>
        {trip.transactions.length === 0 && <p className="empty">Nothing spent on it yet.</p>}
        {trip.transactions.map((tx) => (
          <button key={tx.id} type="button" className="list-row" onClick={() => setOpened(tx)}>
            <span className="num small muted trip-date">{shortDate(tx.date, settings.locale)}</span>
            <span className="grow ellipsis">{tx.displayName}</span>
            <Money cents={tx.amountCents} sign="transaction" precision="cents" />
          </button>
        ))}
        {trip.moreTransactions && (
          <p className="small muted">
            Showing the newest {trip.transactions.length}. The totals count them all.
          </p>
        )}
      </Card>
      {opened && (
        <TransactionSheet
          key={opened.id}
          initial={opened}
          categories={categories}
          onOpen={setOpened}
          onClose={() => setOpened(null)}
        />
      )}
    </>
  )
}
