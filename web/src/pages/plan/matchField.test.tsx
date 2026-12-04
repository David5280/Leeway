// The bill form's "Match payments by" field (MatchField.tsx, billMatch.ts):
// which word of the name it searches, the recent payments it offers, and
// that picking one fills the field and is what the bill saves.

import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { transaction } from '../../test/fake'
import { planServer, renderPlanning } from '../../test/planning'
import { matchSuggestions, MAX_SUGGESTIONS, searchWord } from './billMatch'

const payments = [
  transaction({ id: 't1', date: '2026-11-14', name: 'HYUNDAI MOTOR FINANCE', amountCents: 42565 }),
  transaction({ id: 't2', date: '2026-10-14', name: 'Hyundai  Motor Finance', amountCents: 42565 }),
  transaction({ id: 't3', date: '2026-10-02', name: 'Hyundai Service Center', amountCents: 8900 }),
]

describe('searchWord', () => {
  it('takes the first word of three letters or more', () => {
    expect(searchWord('Hyundai Motor Finance')).toBe('hyundai')
    expect(searchWord('MSE Loan Payment')).toBe('mse')
    expect(searchWord('  my gym')).toBe('gym')
  })

  it('has none for a name without such a word, so nothing is searched', () => {
    expect(searchWord('AT&T')).toBeNull()
    expect(searchWord('')).toBeNull()
  })
})

describe('matchSuggestions', () => {
  it('offers each name once, in lower case, newest first', () => {
    expect(matchSuggestions(payments)).toEqual(['hyundai motor finance', 'hyundai service center'])
  })

  it('offers a few at most', () => {
    const many = Array.from({ length: 9 }, (_, n) => ({ displayName: `Gym ${n}` }))
    expect(matchSuggestions(many)).toHaveLength(MAX_SUGGESTIONS)
  })
})

/** The bills section with the new bill form open, recent payments answering searches. */
async function openNewBill(recent = payments) {
  const server = planServer({
    list_bills: () => ({
      bills: [],
      monthlyCents: 0,
      subscriptionsMonthlyCents: 0,
      cardPayments: [],
    }),
    list_categories: () => [],
    find_recurring: () => [],
    list_transactions: () => ({ transactions: recent, total: recent.length }),
    create_bill: (input) => ({ id: 'new', ...input }),
  })
  renderPlanning('/spending/bills')
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Add a bill' }))
  return { server, user, form: within(screen.getByRole('form', { name: 'New bill' })) }
}

describe('Match payments by', () => {
  it('says what it is for', async () => {
    const { form } = await openNewBill()
    expect(form.getByLabelText('Match payments by')).toHaveAccessibleDescription(
      /A payment with them marks the bill paid/,
    )
  })

  it('offers recent payments like the bill, and saves the one picked', async () => {
    const { server, user, form } = await openNewBill()
    await user.type(form.getByLabelText('Name'), 'Hyundai Motor Finance')
    await user.type(form.getByRole('textbox', { name: 'Amount' }), '425.65')
    const picks = within(await screen.findByRole('group', { name: 'From your recent payments' }))
    // Searched once the name settled, for its first word, among money out only.
    expect(server.actions('list_transactions')).toEqual([
      { search: 'hyundai', minAmountCents: 1, limit: 25 },
    ])
    const pick = picks.getByRole('button', { name: 'hyundai motor finance' })
    await user.click(pick)
    expect(form.getByLabelText('Match payments by')).toHaveValue('hyundai motor finance')
    expect(pick).toHaveAttribute('aria-pressed', 'true')
    expect(picks.getByRole('button', { name: 'hyundai service center' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    await user.click(form.getByRole('button', { name: 'Add bill' }))
    await waitFor(() =>
      expect(server.actions('create_bill')[0]).toMatchObject({
        matchPattern: 'hyundai motor finance',
      }),
    )
  })

  it('offers nothing when no recent payment looks like the bill', async () => {
    const { server, user, form } = await openNewBill([])
    await user.type(form.getByLabelText('Name'), 'Rent')
    await waitFor(() => expect(server.actions('list_transactions')).toHaveLength(1))
    expect(screen.queryByRole('group', { name: 'From your recent payments' })).toBeNull()
  })

  it('searches nothing for a name with no word to look for', async () => {
    const { server, user, form } = await openNewBill()
    await user.type(form.getByLabelText('Name'), 'AT&T')
    // Longer than the wait for the name to settle.
    await new Promise((resolve) => setTimeout(resolve, 500))
    expect(server.actions('list_transactions')).toEqual([])
  })
})
