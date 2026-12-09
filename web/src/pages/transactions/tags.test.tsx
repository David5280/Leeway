// Tags: the chips and box in a transaction's sheet, the tag on an Activity row
// and its filter chip, and Spending's "By tag" card.

import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Output, Transaction } from '../../api/client'
import {
  budgetFor,
  category,
  failing,
  fakeServer,
  renderSignedIn,
  transaction,
} from '../../test/fake'
import { TagsCard } from '../spending/TagsCard'
import { Transactions } from '../Transactions'
import { MAX_TAGS } from './Tags'
import { TransactionSheet } from './TransactionSheet'

type TagTotal = Output<'get_tag_totals'>[number]

const dining = category('Dining')
const transfers = category('Transfers', { kind: 'transfer' })
const categories = [dining, transfers]

const dinner = transaction({
  id: 't1',
  date: '2026-11-17',
  name: 'BISTRO 9',
  merchantName: 'Bistro',
  amountCents: 8400,
  categoryId: dining.id,
  tags: ['date night'],
})

/** What a tag came to, with dates in November. */
function total(tag: string, spentCents: number, count = 1, receivedCents = 0): TagTotal {
  return { tag, spentCents, receivedCents, count, firstDate: '2026-11-02', lastDate: '2026-11-17' }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-17T18:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** A server holding one transaction whose tags it keeps as the real one does. */
function serve(tx: Transaction, inUse: string[] = ['date night']) {
  let current = tx
  const clean = (tags: unknown) => ((tags ?? []) as string[]).map((tag) => tag.trim().toLowerCase())
  return fakeServer({
    list_transactions: () => ({ transactions: [current], total: 1 }),
    list_tags: () => inUse,
    tag_transaction: (input) => {
      const removed = clean(input.removeTags)
      const kept = current.tags.filter((tag) => !removed.includes(tag))
      current = { ...current, tags: [...new Set([...kept, ...clean(input.addTags)])] }
      return current
    },
  })
}

function renderSheet(tx: Transaction) {
  renderSignedIn(
    <TransactionSheet initial={tx} categories={categories} onOpen={() => {}} onClose={() => {}} />,
  )
  return within(screen.getByRole('dialog', { name: tx.displayName }))
}

describe('tags in a transaction’s sheet', () => {
  it('adds a tag as the server keeps it, and takes one off', async () => {
    const server = serve(dinner)
    const sheet = renderSheet(dinner)
    const user = userEvent.setup()
    expect(sheet.getByText('date night')).toBeVisible()

    await user.type(sheet.getByLabelText('Add a tag'), ' Anniversary {Enter}')
    expect(server.actions('tag_transaction')).toEqual([{ id: 't1', addTags: [' Anniversary '] }])
    expect(await sheet.findByText('anniversary')).toBeVisible()
    expect(sheet.getByLabelText('Add a tag')).toHaveValue('')

    await user.click(sheet.getByRole('button', { name: 'Remove the tag date night' }))
    expect(server.actions('tag_transaction').at(-1)).toEqual({
      id: 't1',
      removeTags: ['date night'],
    })
    await waitFor(() => expect(sheet.queryByText('date night')).not.toBeInTheDocument())
  })

  it('offers the tags in use that it does not have yet, and adds nothing blank', async () => {
    const server = serve(dinner, ['date night', 'vacation'])
    const sheet = renderSheet(dinner)
    const user = userEvent.setup()
    const box = sheet.getByLabelText('Add a tag')
    const list = document.getElementById(box.getAttribute('list')!)!
    await waitFor(() =>
      expect([...list.querySelectorAll('option')].map((o) => o.value)).toEqual(['vacation']),
    )
    expect(sheet.getByRole('button', { name: 'Add' })).toBeDisabled()
    await user.type(box, '   {Enter}')
    expect(server.actions('tag_transaction')).toEqual([])
  })

  it('hides the box once a transaction has every tag it may', () => {
    const full = { ...dinner, tags: Array.from({ length: MAX_TAGS }, (_, n) => `tag ${n}`) }
    serve(full)
    const sheet = renderSheet(full)
    expect(sheet.getByText('tag 9')).toBeVisible()
    expect(sheet.queryByLabelText('Add a tag')).not.toBeInTheDocument()
  })

  it('says why a tag was not saved', async () => {
    fakeServer(
      {
        list_transactions: () => ({ transactions: [dinner], total: 1 }),
        list_tags: () => [],
      },
      { '/api/actions/tag_transaction': failing('Keep a tag to 30 characters') },
    )
    const sheet = renderSheet(dinner)
    await userEvent.type(sheet.getByLabelText('Add a tag'), 'x{Enter}')
    expect(await sheet.findByText('Keep a tag to 30 characters')).toBeVisible()
  })

  it('leaves tags off a move between own accounts', () => {
    const moved = { ...dinner, categoryId: transfers.id, tags: [] }
    serve(moved)
    const sheet = renderSheet(moved)
    expect(sheet.queryByLabelText('Add a tag')).not.toBeInTheDocument()
  })
})

/** Shows the address's query string, where the tag filter lives. */
function Address() {
  return <p>Address: {useLocation().search || 'none'}</p>
}

function renderActivity(route = '/spending/activity?range=all') {
  renderSignedIn(
    <Routes>
      <Route
        path="/spending/activity"
        element={
          <>
            <Transactions />
            <Address />
          </>
        }
      />
    </Routes>,
    { route },
  )
}

/** The Activity screen's server: one tagged dinner and the tags in use. */
function serveActivity(inUse: string[], listed: Transaction[] = [dinner]) {
  return fakeServer({
    get_budget: () => budgetFor(categories, []),
    list_categories: () => categories,
    list_rules: () => [],
    list_accounts: () => [],
    list_transactions: () => ({ transactions: listed, total: listed.length }),
    list_tags: () => inUse,
  })
}

describe('tags in Activity', () => {
  it('shows a row’s tags and filters the list to a tag picked from its chip', async () => {
    const server = serveActivity(['date night', 'vacation'])
    renderActivity()
    const user = userEvent.setup()
    expect(await screen.findByRole('button', { name: /Bistro.*tagged date night/ })).toBeVisible()

    await user.click(await screen.findByRole('button', { name: 'Tag: any' }))
    await user.click(screen.getByRole('menuitemradio', { name: 'vacation' }))
    expect(screen.getByText('Address: ?range=all&tag=vacation')).toBeInTheDocument()
    await waitFor(() =>
      expect(server.actions('list_transactions').at(-1)).toMatchObject({ tag: 'vacation' }),
    )

    await user.click(screen.getByRole('button', { name: 'Tag: vacation' }))
    await user.click(screen.getByRole('menuitemradio', { name: 'Any tag' }))
    expect(screen.getByText('Address: ?range=all')).toBeInTheDocument()
  })

  it('keeps the chip for a tag a link named, and lets Clear filters drop it', async () => {
    serveActivity([], [])
    renderActivity('/spending/activity?range=all&tag=vacation')
    expect(await screen.findByRole('button', { name: 'Tag: vacation' })).toBeVisible()
    await userEvent.click(await screen.findByRole('button', { name: 'Clear filters' }))
    expect(screen.getByText('Address: ?range=all')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Tag:/ })).not.toBeInTheDocument()
  })
})

describe('Spending’s By tag card', () => {
  const budget = budgetFor([dining], [{ categoryId: dining.id, amountCents: 100000 }])

  it('leads with the biggest tag’s share of spending, then a bar a tag, each opening its transactions', async () => {
    const server = fakeServer({
      get_tag_totals: () => [
        total('vacation', 60000, 4, 5000),
        total('date night', 8400),
        total('refunds only', 0, 1, 2000),
      ],
    })
    renderSignedIn(<TagsCard budget={budget} />)
    const card = await screen.findByRole('region', { name: 'By tag' })
    expect(within(card).getByText(/came to/).textContent).toBe(
      'vacation came to $600 over 4 transactions, 60% of all spending.',
    )
    const rows = within(card).getAllByRole('link')
    expect(rows.map((row) => row.getAttribute('href'))).toEqual([
      '/spending/activity?tag=vacation&range=all',
      '/spending/activity?tag=date+night&range=all',
    ])
    expect(server.actions('get_tag_totals')).toEqual([
      { start: budget.period.start, end: budget.period.end },
    ])
  })

  it('says one transaction, and shows nothing while no tag took money out', async () => {
    fakeServer({ get_tag_totals: () => [total('date night', 8400)] })
    const { unmount } = renderSignedIn(<TagsCard budget={budget} />)
    expect(await screen.findByText(/over 1 transaction,/)).toBeVisible()
    unmount()

    fakeServer({ get_tag_totals: () => [total('refunds only', 0, 1, 2000)] })
    const { container } = renderSignedIn(<TagsCard budget={budget} />)
    await waitFor(() => expect(container).toBeEmptyDOMElement())
  })
})
