// The bill form's "Match payments by" field (MatchField.tsx, billMatch.ts):
// which word of the name it searches, the recent payments it offers, and
// that picking one fills the field and is what the bill saves.

import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { transaction } from '../../test/fake'
import { planServer, renderPlanning } from '../../test/planning'
import { bankTextKey } from '../../../../server/src/domain/merchantKey'
import { matchSuggestions, MAX_SUGGESTIONS, searchWord } from './billMatch'

const payments = [
  transaction({ id: 't1', date: '2026-11-14', name: 'HYUNDAI MOTOR FINANCE', amountCents: 42565 }),
  transaction({ id: 't2', date: '2026-10-14', name: 'Hyundai  Motor Finance', amountCents: 42565 }),
  transaction({ id: 't3', date: '2026-10-02', name: 'Hyundai Service Center', amountCents: 8900 }),
]

describe('searchWord', () => {
  it('takes the first word of three letters or more that is not too common', () => {
    expect(searchWord('Hyundai Motor Finance')).toBe('hyundai')
    expect(searchWord('MSE Loan Payment')).toBe('mse')
    expect(searchWord('The Home Depot')).toBe('home')
    expect(searchWord('Car payment to Ally')).toBe('ally')
  })

  it('has none for a name without such a word, so nothing is searched', () => {
    expect(searchWord('AT&T')).toBeNull()
    expect(searchWord('')).toBeNull()
  })
})

describe('matchSuggestions', () => {
  it('offers each name once, as the matching reads it, newest first', () => {
    expect(matchSuggestions(payments, 'hyundai')).toEqual([
      'hyundai motor finance',
      'hyundai service center',
    ])
  })

  it('offers only words the bank text holds, so each matches the payment it came from', () => {
    // Shown as "Hyundai Motor Fin Autopay", which this bank text does not hold in a row.
    const ach = transaction({
      id: 'ach',
      date: '2026-11-14',
      name: 'HYUNDAI MOTOR FIN DES:AUTOPAY ID:XXXXX123',
    })
    const [offered] = matchSuggestions([ach], 'hyundai')
    expect(offered).toBeDefined()
    expect(bankTextKey(ach)).toContain(offered)
  })

  it('leaves out transfers, payments to people, and payments found only by their note', () => {
    const others = [
      transaction({
        id: 'move',
        date: '2026-11-01',
        name: 'Hyundai savings',
        transfer: { id: 'x', accountId: 'sav', accountName: 'Savings', date: '2026-11-01' },
      }),
      transaction({
        id: 'jo',
        date: '2026-11-02',
        name: 'Zelle payment to Hyundai Jo',
        person: { app: 'Zelle', direction: 'out', counterparty: 'Hyundai Jo' },
      }),
      transaction({ id: 'note', date: '2026-11-03', name: 'Corner Garage', note: 'hyundai oil' }),
    ]
    expect(matchSuggestions(others, 'hyundai')).toEqual([])
  })

  it('offers a few at most', () => {
    const many = Array.from({ length: 9 }, (_, n) =>
      transaction({ id: `g${n}`, date: '2026-11-01', name: `Gym ${'abcdefghi'[n]}` }),
    )
    expect(matchSuggestions(many, 'gym')).toHaveLength(MAX_SUGGESTIONS)
  })
})

/** The bills section with the new bill form open, recent payments answering searches. */
async function openNewBill(recent = payments) {
  const server = planServer({
    list_bills: () => ({
      bills: [],
      monthlyCents: 0,
      subscriptionsMonthlyCents: 0,
      ended: [],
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
      /A payment with these words marks the bill paid/,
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
    expect(pick).toHaveClass('on')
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
    await user.type(form.getByLabelText('Name'), 'Gym')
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
