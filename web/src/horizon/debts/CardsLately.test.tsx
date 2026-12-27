import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Output } from '../../api/client'
import { cardDirection } from '../../test/cardDirection'
import { fakeServer, renderSignedIn } from '../../test/fake'
import { CardsLately } from './CardsLately'
import { flowRange, flowSteps } from './flows'

type Unusual = Output<'get_unusual_spending'>

const HOLIDAYS = {
  start: '2026-11-20',
  through: '2026-12-25',
  over: true,
  spentCents: 90_000,
  usualCents: 60_000,
  extraCents: 30_000,
  categories: [],
  next: { start: '2027-11-20', perPeriodCents: 1_250, cadence: 'biweek' as const },
}

function show(
  direction: ReturnType<typeof cardDirection> | null,
  holidays: Unusual['holidays'] = null,
) {
  const server = fakeServer({
    get_card_direction: () => direction,
    get_unusual_spending: () => ({ holidays, oneOffs: [] }),
  })
  renderSignedIn(<CardsLately debtFreeDate="2027-03-01" />)
  return server
}

const section = () => screen.findByRole('region', { name: 'Are your cards going down?' })

describe('CardsLately', () => {
  it('answers no, from what was owed to what is, and says what turns it around', async () => {
    show(cardDirection())
    const said = await section()
    expect(within(said).getByText(/^No, up/)).toHaveTextContent('No, up $500')
    expect(within(said).getByText(/^No, up/)).toHaveClass('hz-tone-owe')
    expect(said).toHaveTextContent('You owed $3,500 on Oct 16 and owe $4,000 now.')
    expect(said).toHaveTextContent(/What turns it around: .* under about \$570 until Nov 27/)
    expect(said).toHaveTextContent('The Mar 2027 payoff date only holds once')
    expect(said).not.toHaveTextContent('The holidays')
  })

  it('draws each paycheck up by what went on and down by what was paid', async () => {
    show(cardDirection())
    const drawing = within(await section()).getByRole('img')
    expect(drawing).toHaveAccessibleName(
      'From Oct 16: $1,000 put on, $0 paid. From Oct 30: $500 put on, $1,300 paid. From Nov 13: $300 put on, $0 paid',
    )
    const amounts = [...drawing.querySelectorAll('.hz-strong')].map((one) => one.textContent)
    expect(amounts).toEqual(['+$1,000', '+$500', '−$1,300', '+$300'])
    const bars = [...drawing.querySelectorAll('rect')].map((bar) => ({
      top: Number(bar.getAttribute('y')),
      bottom: Number(bar.getAttribute('y')) + Number(bar.getAttribute('height')),
    }))
    // Each starts where the one before it ended.
    expect(bars[1]!.bottom).toBeCloseTo(bars[0]!.top)
    expect(bars[2]!.top).toBeCloseTo(bars[1]!.top)
    expect(bars[3]!.bottom).toBeCloseTo(bars[2]!.bottom)
  })

  it('says what the holidays had to do with it', async () => {
    show(cardDirection(), HOLIDAYS)
    const said = await section()
    await waitFor(() =>
      expect(said).toHaveTextContent('The holidays cost about $300 over your usual in that time'),
    )
  })

  it('leaves out holidays from before it', async () => {
    const server = show(cardDirection(), { ...HOLIDAYS, through: '2025-12-25' })
    await section()
    await waitFor(() => expect(server.actions('get_unusual_spending')).toHaveLength(1))
    expect(screen.queryByText(/The holidays/)).toBeNull()
  })

  it('answers yes, and leaves the date and the holidays alone', async () => {
    show(cardDirection({ changeCents: -50_000, startedCents: 450_000 }), HOLIDAYS)
    const said = await section()
    expect(within(said).getByText(/^Yes, down/)).toHaveClass('hz-tone-save')
    expect(said).toHaveTextContent('Keep it going.')
    expect(said).not.toHaveTextContent('payoff date')
    expect(said).not.toHaveTextContent('The holidays')
  })

  it('says so when nothing moved, and gives no advice without a plan', async () => {
    show(cardDirection({ changeCents: 0, startedCents: 400_000, room: null }))
    const said = await section()
    expect(said).toHaveTextContent('No, about the same')
    expect(said).not.toHaveTextContent('What turns it around')
  })

  it('is not there without a card a bank feeds', async () => {
    const server = show(null)
    await waitFor(() => expect(server.actions('get_card_direction')).toHaveLength(1))
    expect(screen.queryByRole('region')).toBeNull()
  })

  it('drops the amounts where they would run into each other', async () => {
    const huge = { chargedCents: 900_000_000_000, paidCents: 0, current: false }
    const periods = Array.from({ length: 4 }, (_, i) => ({
      ...{ ...huge, start: `2026-10-0${i + 1}`, end: `2026-10-0${i + 2}` },
    }))
    show(cardDirection({ periods }))
    const drawing = within(await section()).getByRole('img')
    expect(drawing.querySelectorAll('rect')).toHaveLength(4)
    expect(drawing.querySelectorAll('.hz-strong')).toHaveLength(0)
  })
})

describe('flowSteps', () => {
  it('goes from what was owed to what is, and leaves out a paycheck nothing moved in yet', () => {
    const direction = cardDirection()
    const quiet = { ...direction.periods[2]!, chargedCents: 0 }
    const steps = flowSteps({
      ...direction,
      owedCents: 370_000,
      periods: [...direction.periods.slice(0, 2), quiet],
    })
    expect(steps.map((step) => step.paid.toCents)).toEqual([450_000, 370_000])
    expect(flowRange(steps)).toEqual({ least: 350_000, most: 500_000 })
  })
})
