import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Transaction } from '../../api/client'
import { category, failing, fakeServer, renderSignedIn, transaction } from '../../test/fake'
import { readDraft, restCents, splitStrip } from './splitParts'
import { TransactionSheet } from './TransactionSheet'

const groceries = category('Groceries', { color: '#2f855a' })
const household = category('Household', { color: '#6b46c1' })
const transfers = category('Transfers', { kind: 'transfer' })
const categories = [groceries, household, transfers]

const market = transaction({
  id: 't1',
  date: '2026-11-17',
  name: 'MARKET 12',
  merchantName: 'Market',
  amountCents: 6000,
  categoryId: groceries.id,
  categorySource: 'manual',
})

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-17T18:00:00Z'))
})
afterEach(() => vi.useRealTimers())

/** A server holding one transaction that a split changes, as the real one does. */
function serve(tx: Transaction, split = (body: Record<string, unknown>) => body) {
  let current = tx
  return fakeServer({
    list_transactions: () => ({ transactions: [current], total: 1 }),
    split_transaction: (input) => {
      const { parts } = split(input) as { parts: Transaction['splits'] }
      current = { ...current, splits: parts }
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

describe('a split as parts of one strip', () => {
  const parts = [
    { categoryId: household.id, amountCents: 1500 },
    { categoryId: null, amountCents: 500 },
  ]

  it('leaves the rest for the transaction’s own category', () => {
    expect(restCents(market, parts)).toBe(4000)
    expect(restCents({ amountCents: -6000 }, [{ categoryId: null, amountCents: -1000 }])).toBe(5000)
  })

  it('draws the rest first, then each part in its category’s color', () => {
    expect(splitStrip(market, parts, categories)).toEqual([
      { key: 'rest', label: 'Groceries', color: '#2f855a', cents: 4000, part: 4000 / 6000 },
      { key: 'part-0', label: 'Household', color: '#6b46c1', cents: 1500, part: 0.25 },
      {
        key: 'part-1',
        label: 'Needs a category',
        color: 'var(--tone-muted)',
        cents: 500,
        part: 500 / 6000,
      },
    ])
  })

  it('reads typed parts, refusing a missing amount or parts that claim the whole', () => {
    expect(readDraft(6000, [{ categoryId: null, amount: '12.50' }])).toEqual({
      parts: [{ categoryId: null, amountCents: 1250 }],
      problem: null,
    })
    expect(readDraft(6000, [])).toEqual({ parts: [], problem: null })
    const problem = (amount: string, whole = 6000) =>
      readDraft(whole, [{ categoryId: null, amount }]).problem
    expect(problem('')).toBe('Give each part an amount')
    expect(problem('0')).toBe('Give each part an amount')
    expect(problem('5OO')).toBe('Give each part an amount')
    expect(problem('60', -6000)).toBe('The parts must add up to less than the whole')
  })
})

describe('splitting from the sheet', () => {
  it('carves a part out into another category, drawing the split as it is typed', async () => {
    const server = serve(market)
    const sheet = renderSheet(market)
    const user = userEvent.setup()

    await user.click(sheet.getByRole('button', { name: /Split across categories/ }))
    const editor = within(sheet.getByRole('region', { name: 'Split across categories' }))
    expect(editor.getByText(/What is left stays in Groceries/)).toBeInTheDocument()
    expect(editor.getByText('Give each part an amount')).toBeInTheDocument()
    expect(editor.getByRole('button', { name: 'Save split' })).toBeDisabled()
    // A transfer is never a place to file part of a charge.
    const picker = editor.getByRole('combobox', { name: 'Category for part 1' })
    expect(within(picker).queryByRole('option', { name: 'Transfers' })).not.toBeInTheDocument()

    await user.selectOptions(picker, 'Household')
    await user.type(editor.getByRole('textbox', { name: 'Amount for part 1' }), '15')
    await user.click(editor.getByRole('button', { name: 'Save split' }))

    await waitFor(() =>
      expect(server.calls.find((c) => c.path.endsWith('split_transaction'))?.body).toEqual({
        id: 't1',
        parts: [{ categoryId: household.id, amountCents: 1500 }],
      }),
    )
    const split = await sheet.findByLabelText('Split')
    expect(within(split).getByText('Groceries')).toBeInTheDocument()
    expect(within(split).getByText('$45')).toBeInTheDocument()
    expect(within(split).getByText('Household')).toBeInTheDocument()
    expect(within(split).getByText('$15')).toBeInTheDocument()
  })

  it('opens a split with its parts and puts it back whole', async () => {
    const split = { ...market, splits: [{ categoryId: household.id, amountCents: 1500 }] }
    const server = serve(split)
    const sheet = renderSheet(split)
    const user = userEvent.setup()

    await user.click(sheet.getByRole('button', { name: 'Change the split' }))
    const editor = within(sheet.getByRole('region', { name: 'Split across categories' }))
    expect(editor.getByRole('textbox', { name: 'Amount for part 1' })).toHaveValue('15.00')
    expect(editor.getByRole('combobox', { name: 'Category for part 1' })).toHaveValue(household.id)

    await user.click(editor.getByRole('button', { name: 'Remove part 1' }))
    await user.click(editor.getByRole('button', { name: 'Keep it whole' }))
    await waitFor(() =>
      expect(server.calls.find((c) => c.path.endsWith('split_transaction'))?.body).toEqual({
        id: 't1',
        parts: [],
      }),
    )
    expect(await sheet.findByRole('button', { name: /Split across categories/ })).toBeVisible()
  })

  it('stops adding parts at the most the server takes, and cancels with nothing saved', async () => {
    const unsorted = { ...market, categoryId: null }
    const server = serve(unsorted)
    const sheet = renderSheet(unsorted)
    const user = userEvent.setup()
    await user.click(sheet.getByRole('button', { name: /Split across categories/ }))
    const editor = within(sheet.getByRole('region', { name: 'Split across categories' }))
    expect(editor.getByText(/What is left stays in its own category/)).toBeInTheDocument()
    for (let added = 1; added < 9; added++) {
      await user.click(editor.getByRole('button', { name: 'Add a part' }))
    }
    expect(editor.getAllByRole('combobox')).toHaveLength(9)
    expect(editor.queryByRole('button', { name: 'Add a part' })).not.toBeInTheDocument()
    // Typing into one part leaves the others as they were.
    await user.type(editor.getByRole('textbox', { name: 'Amount for part 2' }), '3')
    expect(editor.getByRole('textbox', { name: 'Amount for part 1' })).toHaveValue('')

    await user.click(editor.getByRole('button', { name: 'Cancel' }))
    expect(sheet.getByRole('button', { name: /Split across categories/ })).toBeVisible()
    expect(server.calls.some((c) => c.path.endsWith('split_transaction'))).toBe(false)
  })

  it('files a part under no category, and says so when saving fails', async () => {
    fakeServer(
      { list_transactions: () => ({ transactions: [market], total: 1 }) },
      { '/api/actions/split_transaction': failing('That category does not exist') },
    )
    const sheet = renderSheet(market)
    const user = userEvent.setup()
    await user.click(sheet.getByRole('button', { name: /Split across categories/ }))
    const editor = within(sheet.getByRole('region', { name: 'Split across categories' }))
    const picker = editor.getByRole('combobox', { name: 'Category for part 1' })
    await user.selectOptions(picker, 'Household')
    await user.selectOptions(picker, 'Needs a category')
    expect(picker).toHaveValue('')
    await user.type(editor.getByRole('textbox', { name: 'Amount for part 1' }), '5')
    await user.click(editor.getByRole('button', { name: 'Save split' }))
    expect(await editor.findByText('That category does not exist')).toBeInTheDocument()
  })

  it.each([
    ['a transfer', { ...market, categoryId: transfers.id }],
    ['a transaction of nothing', { ...market, amountCents: 0 }],
  ])('offers no split for %s', (_, tx) => {
    serve(tx)
    expect(renderSheet(tx).queryByRole('button', { name: /Split/ })).not.toBeInTheDocument()
  })
})
