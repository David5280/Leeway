// Wealth's overview cards at a glance: how much of pay is saved, with its
// months as a line, and cash in checking that could earn more, with how much
// of checking payday needs. Each opens its own section of Wealth.

import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkIdleCash } from '../../lib/idleCash'
import { failing, fakeServer, renderSignedIn } from '../../test/fake'
import { IdleCashGlance, SavingGlance } from './Glance'

afterEach(() => vi.unstubAllGlobals())

/** The card by its name, once its figure has loaded. */
function card(name: string) {
  return waitFor(() => {
    const region = screen.getByRole('region', { name })
    within(region).getByRole('link')
    return region
  })
}

/** Where the card's one link goes. */
const opens = (region: HTMLElement) => within(region).getByRole('link').getAttribute('href')

/** A finished month saving `percent` of pay, or an unknown one when null. */
function month(start: string, percent: number | null) {
  return { start, current: false, percent, savedCents: 40_000, payCents: 400_000 }
}

/** The savings rates the server sends: the months, their usual one, and any target of the owner's. */
function rates(
  percents: (number | null)[],
  usualPercent: number | null,
  targetPercent: number | null = null,
) {
  const starts = ['2026-06-01', '2026-07-01', '2026-08-01', '2026-09-01', '2026-10-01']
  return {
    months: percents.map((percent, index) => month(starts[index]!, percent)),
    usual:
      usualPercent === null
        ? null
        : {
            percent: usualPercent,
            savedMonthlyCents: usualPercent * 4000,
            payMonthlyCents: 400_000,
          },
    targetPercent,
    note: 'Counts transfers your bank shows.',
    payEstimated: false,
  }
}

describe('Saving', () => {
  it('shows the usual month with its months as a line, and opens How much you save', async () => {
    fakeServer({ get_savings_rates: () => rates([8, 12, null, 10], 10) })
    renderSignedIn(<SavingGlance />)
    const region = await card('Saving')
    expect(region).toHaveTextContent('10%of pay, in a usual month')
    expect(region).not.toHaveTextContent('aiming for')
    // Three known months draw the line; the unknown one is left out, not a zero.
    const line = region.querySelector('.tab-visual svg')
    expect(line).toHaveAttribute('aria-hidden', 'true')
    expect(opens(region)).toBe('/wealth/savings')
  })

  it('names the target beside the usual month', async () => {
    fakeServer({ get_savings_rates: () => rates([9, 11], 10, 15) })
    renderSignedIn(<SavingGlance />)
    const region = await card('Saving')
    expect(region).toHaveTextContent('10%of pay, in a usual month, aiming for 15%')
  })

  it('says what is missing before any month has a rate', async () => {
    fakeServer({ get_savings_rates: () => rates([null, null], null, 20) })
    renderSignedIn(<SavingGlance />)
    const region = await card('Saving')
    expect(region).toHaveTextContent(
      'Not known yetPay shows, but no saving does yet, aiming for 20%',
    )
    // Nothing to draw yet, so the picture takes no space.
    expect(region.querySelector('.tab-visual svg')).toBeNull()
  })

  it('shows why the rates could not be read', async () => {
    fakeServer({}, { '/api/actions/get_savings_rates': failing('Database unavailable', 500) })
    renderSignedIn(<SavingGlance />)
    expect(await screen.findByText(/Database unavailable/)).toBeInTheDocument()
  })
})

/** $8,059.99 in checking, $1,200 of bills and $50 a day for 10 days to payday. */
const flush = {
  checkingCents: 805_999,
  cashKnown: true,
  billsCents: 120_000,
  cardsOwedCents: 0,
  dailySpendCents: 5_000,
  daysToSpend: 10,
  nextPayday: '2026-11-27',
  paydayKnown: true,
  overdrawn: false,
  tight: false,
}

describe('Idle cash', () => {
  it('shows the spare cash, how much of checking payday needs, and opens How much you save', async () => {
    const spare = checkIdleCash(flush)
    expect(spare.suggested).toBe(true)
    fakeServer({ get_idle_cash: () => spare })
    renderSignedIn(<IdleCashGlance />)
    const region = await card('Idle cash')
    expect(region).toHaveTextContent(/in checking is needed by payday/)
    expect(region).toHaveTextContent(/could earn about \$\d+ a year in savings/)
    const track = region.querySelector<HTMLElement>('.track')!
    expect(track).toHaveAttribute('aria-hidden', 'true')
    const share = (spare.neededCents / spare.checkingCents) * 100
    const width = parseFloat((track.firstElementChild as HTMLElement).style.width)
    expect(width).toBeCloseTo(share, 3)
    expect(opens(region)).toBe('/wealth/savings')
  })

  it('shows nothing when no cash is spare', async () => {
    const tight = checkIdleCash({ ...flush, checkingCents: 150_000 })
    expect(tight.suggested).toBe(false)
    const server = fakeServer({ get_idle_cash: () => tight })
    const { container } = renderSignedIn(<IdleCashGlance />)
    await waitFor(() => expect(server.actions('get_idle_cash')).toHaveLength(1))
    await waitFor(() => expect(container).toBeEmptyDOMElement())
  })

  it('shows why the cash could not be read', async () => {
    fakeServer({}, { '/api/actions/get_idle_cash': failing('Database unavailable', 500) })
    renderSignedIn(<IdleCashGlance />)
    expect(await screen.findByText(/Database unavailable/)).toBeInTheDocument()
  })
})
