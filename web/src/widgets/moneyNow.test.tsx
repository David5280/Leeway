// Under Home's lead, the rest of the picture: checking and the bills before
// payday, the next paycheck, what is owed and net worth, each opening its page.

import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { NetWorth } from '../api/client'
import { fakeServer, renderSignedIn } from '../test/fake'
import { cashFlow } from '../test/planning'
import { cashFacts, MoneyNow, worthFacts } from './MoneyNow'

const money = (cents: number) => `$${cents / 100}`
const date = (iso: string) => iso

const worth = (netWorthCents: number, liabilitiesCents: number): NetWorth => ({
  assetsCents: netWorthCents + liabilitiesCents,
  liabilitiesCents,
  netWorthCents,
  history: [],
  historyStart: null,
  estimatedBefore: null,
  leftOut: [],
})

describe('Your money now', () => {
  it('shows checking, the next paycheck, what is owed and net worth, each opening its page', async () => {
    fakeServer({
      get_cash_flow: () => cashFlow({ expectedPayCents: 311_000 }),
      get_net_worth: () => worth(-20_000, 825_900),
    })
    renderSignedIn(<MoneyNow />)
    const list = await screen.findByRole('list', { name: 'Your money now' })
    await within(list).findByText('Net worth')
    const facts = within(list).getAllByRole('link')
    expect(facts.map((fact) => [fact.textContent, fact.getAttribute('href')])).toEqual([
      ['In checking$1,500$60.00 of bills before payday', '/spending/bills'],
      ['Next paycheck$3,110Due Fri, Nov 27', '/plan'],
      ['Owed$8,259On cards and loans', '/plan/cards'],
      ['Net worth\u2212$200What you own, less what you owe', '/wealth'],
    ])
    // Red only for the net worth below zero.
    expect(list.querySelectorAll('.money-problem')).toHaveLength(1)
  })

  it('shows nothing until a figure comes back, never $0', () => {
    const never = () => new Promise(() => {})
    fakeServer({ get_cash_flow: never, get_net_worth: never })
    renderSignedIn(<MoneyNow />)
    expect(screen.queryByRole('list', { name: 'Your money now' })).not.toBeInTheDocument()
  })
})

describe('cashFacts', () => {
  it('leaves out cash no checking balance shows, and a paycheck not found', () => {
    expect(cashFacts(cashFlow({ cashKnown: false }), money, date)).toEqual([])
  })

  it('says when there are no bills before payday, and when payday is a guess', () => {
    const flow = cashFlow({ billsDueCents: 0, expectedPayCents: 100_000, paydayEstimate: true })
    expect(cashFacts(flow, money, date).map((fact) => fact.line)).toEqual([
      'No bills before payday',
      'Likely 2026-11-27',
    ])
  })
})

describe('worthFacts', () => {
  it('reads what is owed and net worth from the net worth answer', () => {
    expect(worthFacts(worth(5_000, 1_000)).map((fact) => fact.cents)).toEqual([1_000, 5_000])
  })
})
