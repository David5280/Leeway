// For a year that cost more than it brought in: the money that came in from
// outside and counts as no income, like a loan or something sold, the most
// first. Each opens, so one that was pay after all can be filed as income.

import { useState } from 'react'
import type { Transaction } from '../../api/client'
import { useAction } from '../../api/hooks'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { shortDate } from '../../lib/format'
import { TransactionSheet } from '../../pages/transactions/TransactionSheet'
import type { YearMoney } from './year'

export function WhatCovered({ money: { year, months, keptCents } }: { money: YearMoney }) {
  const range = { start: months[0]!.start, end: `${year}-12-31` }
  const { data } = useAction('get_outside_money', range)
  if (!data) return null
  const restCents = -keptCents - data.totalCents
  return (
    <section className="hz-wide hz-covered" aria-labelledby="covered">
      <div>
        <h2 id="covered">What covered the difference</h2>
        {data.count > 0 && (
          <p>
            <strong>
              <Money cents={data.totalCents} />
            </strong>{' '}
            came in from outside the accounts Leeway knows, so it counts as no income: a loan,
            savings kept elsewhere, something sold. If one was pay, press it and file it as income.
          </p>
        )}
        {restCents > 0 && (
          <p>
            {data.count > 0 ? 'The other ' : 'All '}
            <Money cents={restCents} /> went on cards or came out of what you had.
          </p>
        )}
      </div>
      {data.count > 0 && (
        <div>
          <Arrivals biggest={data.biggest} more={data.count - data.biggest.length} />
        </div>
      )}
    </section>
  )
}

/** The largest ones, each a bar against the first. */
function Arrivals({ biggest, more }: { biggest: Transaction[]; more: number }) {
  const { settings } = useApp()
  const { data: categories = [] } = useAction('list_categories')
  const [opened, setOpened] = useState<Transaction | null>(null)
  const most = Math.abs(biggest[0]!.amountCents)
  return (
    <>
      <ul className="hz-arrivals">
        {biggest.map((one) => (
          <li key={one.id}>
            <button type="button" onClick={() => setOpened(one)}>
              <span>
                {one.displayName} <small>{shortDate(one.date, settings.locale)}</small>
              </span>
              <strong>
                <Money cents={-one.amountCents} />
              </strong>
              <span
                className="hz-bar hz-owe"
                style={{ width: `${(-one.amountCents / most) * 100}%` }}
                aria-hidden="true"
              />
            </button>
          </li>
        ))}
      </ul>
      {more > 0 && <p className="hz-hint">And {more} smaller.</p>}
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
