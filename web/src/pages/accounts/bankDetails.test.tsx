// What a card's or loan's page shows from its bank: the next payment, the
// statement balance that avoids interest, the last payment, interest charged
// and each rate.

import { screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Account } from '../../api/client'
import { NO_BANK_DETAILS, type BankDetails } from '../../test/bankDetails'
import { fakeServer, renderSignedIn } from '../../test/fake'
import { account } from '../../test/planning'
import { BankDetailsCard } from './BankDetailsCard'
import { InterestCard } from './CardInterest'

// A fixed day, so a due date stays ahead of it.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-20T18:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const card = (details: Partial<BankDetails>, fields: Partial<Account> = {}) =>
  account({
    id: 'cc',
    name: 'Travel card',
    type: 'credit',
    balanceCents: 240_000,
    bankDetails: { ...NO_BANK_DETAILS, ...details },
    ...fields,
  })

const panel = () => screen.getByRole('region', { name: 'From your bank' })

describe("a card's or loan's details from its bank", () => {
  it('leads with the minimum and due date, then the statement balance that avoids interest', () => {
    fakeServer({})
    renderSignedIn(
      <BankDetailsCard
        account={card({
          nextPaymentDueDate: '2026-12-05',
          minimumPaymentCents: 3_500,
          lastStatementBalanceCents: 120_050,
          lastPaymentCents: 50_000,
          lastPaymentDate: '2026-11-08',
          interestChargedCents: 2_814,
          aprPercent: 24.99,
          rates: [
            { type: 'purchase', aprPercent: 24.99, balanceCents: 70_000, interestCents: 2_814 },
            { type: 'special', aprPercent: 0, balanceCents: 50_000, interestCents: 0 },
          ],
        })}
      />,
    )
    expect(panel()).toHaveTextContent('Minimum $35.00 due Dec 5')
    expect(panel()).toHaveTextContent(
      'Pay the statement balance, $1,200.50 by Dec 5, to avoid interest.',
    )
    const facts = within(panel())
      .getAllByRole('term')
      .map((term) => term.parentElement!.textContent)
    expect(facts).toEqual([
      'Last payment$500.00 on Nov 8',
      'Interest last statement$28.14',
      'Purchases APR24.99% on $700',
      'Special rate APR0% on $500',
    ])
  })

  it('says nothing of the statement balance once paid, or once its due date has passed', () => {
    fakeServer({})
    const statement = {
      nextPaymentDueDate: '2026-12-05',
      minimumPaymentCents: 3_500,
      lastStatementBalanceCents: 120_050,
      lastStatementDate: '2026-11-10',
    }
    const { unmount } = renderSignedIn(
      <BankDetailsCard
        account={card({ ...statement, lastPaymentCents: 120_050, lastPaymentDate: '2026-11-15' })}
      />,
    )
    expect(panel()).not.toHaveTextContent('avoid interest')
    unmount()
    renderSignedIn(
      <BankDetailsCard account={card({ ...statement, nextPaymentDueDate: '2026-11-18' })} />,
    )
    expect(panel()).not.toHaveTextContent('avoid interest')
  })

  it('asks only for what is left of the statement once part of it is paid', () => {
    fakeServer({})
    renderSignedIn(
      <BankDetailsCard
        account={card({
          nextPaymentDueDate: '2026-12-05',
          lastStatementBalanceCents: 120_050,
          lastStatementDate: '2026-11-10',
          lastPaymentCents: 20_050,
          lastPaymentDate: '2026-11-15',
        })}
      />,
    )
    expect(panel()).toHaveTextContent(
      'Pay the rest of the statement balance, $1,000.00 by Dec 5, to avoid interest.',
    )
  })

  it('says no payment is due when the bank asks for none, never $0.00 by a date', () => {
    fakeServer({})
    renderSignedIn(
      <BankDetailsCard
        account={card({ nextPaymentDueDate: '2026-11-10', minimumPaymentCents: 0 })}
      />,
    )
    expect(panel()).toHaveTextContent('No payment due')
    expect(panel()).not.toHaveTextContent('Nov 10')
  })

  it('says in red when the bank flags a payment overdue', () => {
    fakeServer({})
    renderSignedIn(
      <BankDetailsCard
        account={card({
          nextPaymentDueDate: '2026-11-10',
          minimumPaymentCents: 3_500,
          isOverdue: true,
        })}
      />,
    )
    const lead = within(panel()).getByText(/Overdue/)
    expect(lead).toHaveTextContent('Overdue: minimum $35.00 was due Nov 10')
    expect(lead).toHaveClass('over')
  })

  it('reads plainly when the bank gives a due date but no amount', () => {
    fakeServer({})
    renderSignedIn(
      <BankDetailsCard account={card({ nextPaymentDueDate: '2026-11-10', isOverdue: true })} />,
    )
    expect(within(panel()).getByText(/Overdue/).textContent).toBe('Overdue: minimum was due Nov 10')
  })

  it("gives a loan's rate, payoff and what it is behind by", () => {
    fakeServer({})
    renderSignedIn(
      <BankDetailsCard
        account={card(
          {
            kind: 'mortgage',
            nextPaymentDueDate: '2026-12-01',
            minimumPaymentCents: 180_000,
            aprPercent: 6.5,
            payoffDate: '2054-06-01',
            pastDueCents: 180_000,
            isOverdue: true,
          },
          { type: 'loan', name: 'Home loan' },
        )}
      />,
    )
    expect(panel()).toHaveTextContent('Overdue: payment $1,800.00 was due Dec 1')
    const facts = within(panel())
      .getAllByRole('term')
      .map((term) => term.parentElement!.textContent)
    expect(facts).toEqual(['Past due$1,800.00', 'Rate6.5%', 'MaturesJun 2054'])
    // A loan has no statement balance that avoids interest.
    expect(panel()).not.toHaveTextContent('avoid interest')
  })

  it('shows nothing for an account its bank says nothing more about', () => {
    fakeServer({})
    const { container } = renderSignedIn(
      <BankDetailsCard account={card({}, { bankDetails: null })} />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it("says a card's rate came from its bank, so it is never asked for", () => {
    fakeServer({})
    renderSignedIn(<InterestCard account={card({}, { aprPercent: 24.99, aprFromBank: true })} />)
    expect(screen.getByRole('region', { name: 'Interest on this card' })).toHaveTextContent(
      'at 24.99% APR, from your bank.',
    )
  })
})
