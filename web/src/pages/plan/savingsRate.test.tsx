// "How much of your pay do you save?", which leads How much you save under Wealth.

import { fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { failing, fakeServer, renderSignedIn } from '../../test/fake'
import { RATE_MONTHS, SavingsRateCard } from './SavingsRate'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const NOTE =
  'Counts transfers your bank shows. Money taken from pay, like a pension or a 401(k), counts once you add it under Retirement.'
const rate = (start: string, percent: number | null, current = false) => ({
  start,
  current,
  percent,
  savedCents: percent === null ? 0 : percent * 4000,
  payCents: 400000,
})

const region = () => screen.getByRole('region', { name: 'Savings rate' })
const fills = () =>
  [...region().querySelectorAll('svg.chart-svg g[aria-hidden] > path')].map((path) =>
    path.getAttribute('fill'),
  )

describe('SavingsRateCard', () => {
  it('answers with a usual month, each month against the usual, and what was counted', async () => {
    const server = fakeServer({
      get_savings_rates: () => ({
        months: [rate('2026-09-01', 10), rate('2026-10-01', 14), rate('2026-11-01', 3, true)],
        usual: { percent: 12, savedMonthlyCents: 48000, payMonthlyCents: 400000 },
        targetPercent: null,
        note: NOTE,
        payEstimated: false,
      }),
    })
    renderSignedIn(<SavingsRateCard />)
    await screen.findByText('of pay, in a usual month')
    expect(server.actions('get_savings_rates')).toEqual([{ months: RATE_MONTHS }])
    expect(region()).toHaveTextContent('How much of your pay do you save?')
    expect(region()).toHaveTextContent('12%of pay, in a usual month')
    expect(region()).toHaveTextContent(NOTE)
    expect(region()).not.toHaveTextContent('Pay is an estimate')
    // Without a target of their own, no month is marked as reaching one.
    expect(fills()).toEqual(['var(--tone-muted)', 'var(--tone-muted)', 'var(--tone-muted)'])
    expect(within(region()).getByText('Usual')).toBeInTheDocument()
    expect(within(region()).getByRole('img')).toHaveAccessibleDescription(
      'Sep 2026: 10%. Oct 2026: 14%. Nov 2026: 3%. Usual: 12%.',
    )
  })

  it('says pay is an estimate while the current employer has paid once', async () => {
    fakeServer({
      get_savings_rates: () => ({
        months: [rate('2026-09-01', 10), rate('2026-10-01', 14), rate('2026-11-01', 3, true)],
        usual: { percent: 12, savedMonthlyCents: 48000, payMonthlyCents: 400000 },
        targetPercent: null,
        note: NOTE,
        payEstimated: true,
      }),
    })
    renderSignedIn(<SavingsRateCard />)
    await screen.findByText('of pay, in a usual month')
    expect(region()).toHaveTextContent(
      'Pay is an estimate for now, until more paychecks show how often it comes.',
    )
  })

  it('marks months that reached the owner’s own target, and reads out each month', async () => {
    fakeServer({
      get_savings_rates: () => ({
        months: [rate('2026-09-01', 20), rate('2026-10-01', null), rate('2026-11-01', 5, true)],
        usual: { percent: 20, savedMonthlyCents: 80000, payMonthlyCents: 400000 },
        targetPercent: 15,
        note: NOTE,
        payEstimated: false,
      }),
    })
    renderSignedIn(<SavingsRateCard />)
    await screen.findByText('Your target')
    // October has no rate, so no bar: it is not known, not zero.
    expect(fills()).toEqual(['var(--tone-in)', 'var(--tone-muted)'])
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      width: 540,
    } as DOMRect)
    const hit = within(region()).getByTestId('chart-hit')
    const readout = () => region().querySelector('.chart-readout')
    fireEvent.pointerMove(hit, { clientX: 60 })
    expect(readout()).toHaveTextContent('Sep 202620% of pay saved$800 of $4,000')
    fireEvent.pointerMove(hit, { clientX: 270 })
    expect(readout()).toHaveTextContent('Not known yet: $4,000 of pay, no saving seen')
    fireEvent.pointerMove(hit, { clientX: 500 })
    expect(readout()).toHaveTextContent('5% of pay saved so far')
  })

  it('waits for a finished month of pay before it answers', async () => {
    fakeServer({
      get_savings_rates: () => ({
        months: [rate('2026-11-01', null, true)],
        usual: null,
        targetPercent: null,
        note: NOTE,
        payEstimated: false,
      }),
    })
    renderSignedIn(<SavingsRateCard />)
    expect(await screen.findByText('A rate shows once a month of pay ends.')).toBeInTheDocument()
    expect(within(region()).queryByText('Usual')).not.toBeInTheDocument()
    // No finished month had pay, so there is no month to describe.
    expect(region().querySelector('.row-between')).toBeNull()
  })

  it('shows the pay it saw and how to add saving, instead of empty bars', async () => {
    fakeServer({
      get_savings_rates: () => ({
        months: [
          rate('2026-10-01', null),
          rate('2026-11-01', null),
          rate('2026-12-01', null, true),
        ],
        usual: null,
        targetPercent: null,
        note: NOTE,
        payEstimated: false,
      }),
    })
    renderSignedIn(<SavingsRateCard />)
    expect(await screen.findByText('Pay shows, but no saving does yet.')).toBeInTheDocument()
    expect(region()).toHaveTextContent('Not known yet')
    // The newest finished month with pay, not the month still running.
    expect(region()).toHaveTextContent('Nov 2026$4,000 of pay, no saving seen')
    expect(region().querySelector('svg.chart-svg')).toBeNull()
    expect(
      within(region()).getByRole('link', { name: 'Add money taken from pay' }),
    ).toHaveAttribute('href', '/wealth/retirement')
  })

  it('keeps huge amounts and rates on the chart', async () => {
    fakeServer({
      get_savings_rates: () => ({
        months: [
          { start: '2026-10-01', current: false, percent: 90, savedCents: 9e14, payCents: 1e15 },
        ],
        usual: { percent: 90, savedMonthlyCents: 360000, payMonthlyCents: 400000 },
        targetPercent: 90,
        note: NOTE,
        payEstimated: false,
      }),
    })
    renderSignedIn(<SavingsRateCard />)
    expect(await screen.findByText('90%', { selector: '.mid-number' })).toBeInTheDocument()
  })

  it('stops a month over 100% at the top and writes its real rate over it', async () => {
    fakeServer({
      get_savings_rates: () => ({
        months: [rate('2026-09-01', 10), rate('2026-10-01', 140), rate('2026-11-01', 12)],
        usual: { percent: 12, savedMonthlyCents: 48000, payMonthlyCents: 400000 },
        targetPercent: null,
        note: NOTE,
        payEstimated: false,
      }),
    })
    renderSignedIn(<SavingsRateCard />)
    // The usual month is the middle one, so the big month does not set it.
    expect(await screen.findByText('12%', { selector: '.mid-number' })).toBeInTheDocument()
    const chart = within(region()).getByRole('img')
    expect(chart).toHaveTextContent('140%')
    // The scale stops at all of pay rather than stretching to fit the one month.
    expect(chart).toHaveTextContent('100%')
    expect(chart).not.toHaveTextContent('150%')
    // The big month's bar stops exactly at the 100% gridline.
    const tick = [...chart.querySelectorAll('text.chart-axis')].find(
      (text) => text.textContent === '100%' && text.getAttribute('text-anchor') === 'end',
    )!
    const gridY = Number(tick.getAttribute('y')) - 4
    const bars = [...chart.querySelectorAll('g[aria-hidden] > path')]
    const barTop = (bar: Element) => Number(/Q[\d.]+,([\d.]+)/.exec(bar.getAttribute('d')!)![1])
    expect(barTop(bars[1]!)).toBeCloseTo(gridY, 6)
    expect(barTop(bars[0]!)).toBeGreaterThan(gridY)
  })

  it('opens the math from its question, while the bars keep their readout', async () => {
    fakeServer({
      get_savings_rates: () => ({
        months: [rate('2026-09-01', 10), rate('2026-10-01', 14), rate('2026-11-01', 3, true)],
        usual: { percent: 12, savedMonthlyCents: 48000, payMonthlyCents: 400000 },
        targetPercent: null,
        note: NOTE,
        payEstimated: false,
      }),
    })
    renderSignedIn(<SavingsRateCard />)
    await screen.findByText('of pay, in a usual month')
    const button = within(region()).getByRole('button')
    // The chart is outside the button, so a finger on it reads the chart.
    expect(button).not.toContainElement(within(region()).getByRole('img'))
    await userEvent.click(button)
    const sheet = screen.getByRole('dialog', { name: 'Savings rate' })
    expect(within(sheet).getByRole('region', { name: 'How it adds up' })).toHaveTextContent(
      'Usual month 12% = Saved a month $480 divided by Pay a month $4,000',
    )
  })

  it('says why the rates could not be read', async () => {
    fakeServer({}, { '/api/actions/get_savings_rates': failing('Database is down') })
    renderSignedIn(<SavingsRateCard />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Database is down')
  })
})
