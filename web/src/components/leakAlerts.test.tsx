// Money leaks among the account alerts (a charge made twice, a price gone
// up): amber, labelled, opening that merchant's charges on the account, and
// hidden from home one charge at a time.

import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { duplicateAlert, priceRiseAlert } from '../../../server/src/domain/leaks/leakAlerts'
import { accountAlertLink } from '../../../server/src/domain/notifications/words'
import type { AccountAlert } from '../api/client'
import { budgetFor, fakeServer, renderSignedIn } from '../test/fake'
import { homeAlertHandlers } from '../test/homeAlerts'
import { AlertsWidget } from '../widgets/Alerts'
import { ALERT_LABELS, alertKey, alertPath, alertTone } from './AccountAlerts'

afterEach(() => vi.unstubAllGlobals())

const format = {
  money: (cents: number) => `$${(cents / 100).toFixed(2)}`,
  date: (date: string) => date.slice(5),
}

/** A posted charge on the checking account. */
const charge = (id: string, date: string, amountCents: number) => ({
  id,
  accountId: 'chk',
  date,
  name: 'NETFLIX.COM',
  merchantName: 'Netflix',
  amountCents,
})

const twice: AccountAlert = duplicateAlert(
  {
    accountId: 'chk',
    charges: [
      charge('11111111-1111-4111-8111-111111111111', '2026-11-03', 1549),
      charge('22222222-2222-4222-8222-222222222222', '2026-11-04', 1549),
    ],
  },
  { accountName: 'Everyday', merchant: 'Netflix & Co' },
  format,
)

const rise: AccountAlert = priceRiseAlert(
  {
    charge: charge('33333333-3333-4333-8333-333333333333', '2026-11-12', 1199),
    previousCents: 1099,
    previousId: '30000000-3000-4000-8000-300000000000',
  },
  { accountName: 'Everyday', merchant: 'Spotify' },
  format,
)

/** A rise on a payment that may have gone to a person: it names no one. */
const unnamed: AccountAlert = priceRiseAlert(
  {
    charge: charge('44444444-4444-4444-8444-444444444444', '2026-11-01', 165000),
    previousCents: 150000,
    previousId: '40000000-4000-4000-8000-400000000000',
  },
  { accountName: 'Everyday', merchant: null },
  format,
)

describe('a leak alert', () => {
  it('opens the merchant’s charges on that account', () => {
    expect(alertPath(twice)).toBe(
      '/spending/activity?account=chk&range=all&merchant=22222222-2222-4222-8222-222222222222&merchantName=Netflix+%26+Co',
    )
    expect(alertPath(rise)).toBe(
      '/spending/activity?account=chk&range=all&merchant=33333333-3333-4333-8333-333333333333&merchantName=Spotify',
    )
  })

  it('that names no one still opens the matching charges, with no name in the link', () => {
    expect(unnamed.message).toBe('A repeating payment went up to $1650.00, from $1500.00.')
    expect(alertPath(unnamed)).toBe(
      '/spending/activity?account=chk&range=all&merchant=44444444-4444-4444-8444-444444444444',
    )
  })

  it('opens the same screen as its notification, as every other alert does', () => {
    const low: AccountAlert = { ...twice, kind: 'low_balance', charge: undefined }
    const bill: AccountAlert = {
      ...low,
      kind: 'bill_change',
      bill: { id: 'bill-1', name: 'Comcast', usualCents: 7_900 },
    }
    expect(alertPath(low)).toBe('/accounts/chk')
    for (const alert of [twice, rise, unnamed, low, bill]) {
      expect(accountAlertLink(alert)).toBe(alertPath(alert))
    }
  })

  it('is a warning, never red, with a word for its kind', () => {
    expect(alertTone(twice)).toBe('warn')
    expect(alertTone(rise)).toBe('warn')
    expect(ALERT_LABELS.duplicate_charge).toBe('Twice')
    expect(ALERT_LABELS.price_rise).toBe('Price')
  })

  it('is news, not a warning, for a yearly charge that has not come yet', () => {
    const returning: AccountAlert = { ...twice, kind: 'renewal', severity: 'info' }
    expect(alertTone(returning)).toBe('info')
    expect(ALERT_LABELS.renewal).toBe('Yearly')
    expect(accountAlertLink(returning)).toBe(alertPath(returning))
  })

  it('is keyed by its charge, so two leaks on one account stay apart', () => {
    const other = { ...twice, charge: { ...twice.charge!, id: 'another' } }
    expect(alertKey(twice)).not.toBe(alertKey(other))
  })
})

describe('leaks in Heads up on Home', () => {
  const headsUp = () => screen.getByRole('region', { name: 'Heads up' })

  it('lists both in amber, and hides one by its charge', async () => {
    const server = fakeServer({
      list_connections: () => [],
      ...homeAlertHandlers([twice, rise]).handlers,
    })
    renderSignedIn(<AlertsWidget budget={budgetFor([], [])} />)
    const link = await screen.findByRole('link', { name: /Netflix & Co charged \$15\.49 twice/ })
    expect(link).toHaveAttribute('href', alertPath(twice))
    expect(headsUp()).toHaveClass('warn-card')

    await userEvent.click(
      screen.getByRole('button', {
        name: 'Hide from home: Spotify went up to $11.99, from $10.99.',
      }),
    )
    await waitFor(() => expect(screen.queryByText(/Spotify went up/)).not.toBeInTheDocument())
    expect(server.actions('hide_home_alert')).toEqual([
      { kind: 'price_rise', accountId: 'chk', chargeId: '33333333-3333-4333-8333-333333333333' },
    ])
    expect(screen.getByText(/Netflix & Co charged/)).toBeInTheDocument()
  })
})
