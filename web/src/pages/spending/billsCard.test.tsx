// Bills and subscriptions on Spending: what the tracked bills cost a month,
// the next few due, and the whole card leading to every bill. Payday keeps
// only the paycheck's bills line, so this is where bills are found.

import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bill } from '../../test/planning'
import { renderSpending, serveSpending } from '../../test/spending'
import { BILLS_SHOWN, moreBillsWords } from './BillsCard'

afterEach(() => vi.unstubAllGlobals())

/** Four bills, soonest due first, as list_bills orders them. */
const BILLS = [
  bill({ name: 'Rent', amountCents: 150_000, anchorDate: '2026-11-20' }),
  bill({ name: 'Netflix', amountCents: 1_549, anchorDate: '2026-11-22', kind: 'subscription' }),
  bill({ name: 'Comcast', amountCents: 8_900, anchorDate: '2026-11-25' }),
  bill({ name: 'Car loan', amountCents: 42_565, anchorDate: '2026-11-28' }),
]

const listed = {
  list_bills: () => ({
    bills: BILLS,
    monthlyCents: 203_014,
    subscriptionsMonthlyCents: 1_549,
    ended: [],
    cardPayments: [],
  }),
}

const card = () => screen.findByRole('link', { name: /Bills and subscriptions/ })

describe('Bills and subscriptions on Spending', () => {
  it('totals the bills a month and lists the next few due, soonest first', async () => {
    serveSpending(undefined, listed)
    renderSpending()
    const bills = await card()
    expect(bills).toHaveTextContent('$2,030 a month, $15 of it subscriptions')
    const names = within(bills)
      .getAllByText(/^(Rent|Netflix|Comcast|Car loan)$/)
      .map((name) => name.textContent)
    expect(names).toEqual(['Rent', 'Netflix', 'Comcast'])
    expect(bills).toHaveTextContent('$1,500.00')
    expect(bills).toHaveTextContent('1 more, and repeating charges Leeway found')
  })

  it('opens every bill and subscription', async () => {
    serveSpending(undefined, listed)
    renderSpending()
    const user = userEvent.setup()
    expect(await card()).toHaveAttribute('href', '/spending/bills')
    await user.click(await card())
    expect(await screen.findByText('Landed on /spending/bills')).toBeVisible()
  })

  it('leaves subscriptions out of the total line when there are none', async () => {
    const noSubscriptions = {
      list_bills: () => ({ ...listed.list_bills(), subscriptionsMonthlyCents: 0 }),
    }
    serveSpending(undefined, noSubscriptions)
    renderSpending()
    const bills = await card()
    expect(bills).toHaveTextContent('$2,030 a month')
    expect(bills).not.toHaveTextContent('of it subscriptions')
  })

  it('says when none is tracked yet, and still leads to the bills', async () => {
    serveSpending()
    renderSpending()
    const bills = await card()
    expect(bills).toHaveTextContent('No bills tracked yet.')
    expect(bills).not.toHaveTextContent('a month')
  })

  it('stays off an earlier period, whose bills are long since due', async () => {
    serveSpending(undefined, listed)
    renderSpending('/spending?period=-1')
    await screen.findByRole('region', { name: 'Latest transactions' })
    expect(screen.queryByRole('link', { name: /Bills and subscriptions/ })).toBeNull()
  })
})

describe('moreBillsWords', () => {
  it('counts the bills past the first few, or points to them all', () => {
    expect(BILLS_SHOWN).toBe(3)
    expect(moreBillsWords(2)).toBe('2 more, and repeating charges Leeway found')
    expect(moreBillsWords(0)).toBe('All bills, and repeating charges Leeway found')
  })
})
