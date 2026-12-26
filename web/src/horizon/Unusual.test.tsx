import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { UnusualSpending } from '../../../server/src/domain/unusualSpending'
import type { Settings } from '../api/client'
import { fakeServer, renderSignedIn, settingsWith } from '../test/fake'
import { Unusual } from './Unusual'

const HOLIDAYS: NonNullable<UnusualSpending['holidays']> = {
  start: '2026-11-20',
  through: '2026-12-25',
  over: true,
  spentCents: 139_600,
  usualCents: 43_200,
  extraCents: 96_400,
  categories: [
    { categoryId: 'gifts', name: 'Gifts', spentCents: 80_000, usualCents: 0, extraCents: 80_000 },
    {
      categoryId: 'food',
      name: 'Food',
      spentCents: 60_000,
      usualCents: 40_000,
      extraCents: 20_000,
    },
  ],
  next: { start: '2027-11-20', perPeriodCents: 4_100, cadence: 'biweek' },
}
const COUCH = { name: 'Big Couch Co', date: '2026-11-10', amountCents: 90_000, categoryId: null }

function open(found: UnusualSpending, settings?: Settings) {
  const server = fakeServer({ get_unusual_spending: () => found })
  const page = renderSignedIn(<Unusual today="2026-12-26" />, { settings })
  return { ...page, server }
}

describe('Unusual', () => {
  it('shows what the holidays cost over usual, and what makes the next ones easy', async () => {
    const paid = settingsWith({
      period: { kind: 'paycheck', frequency: 'biweekly', anchorDate: '2026-12-18' },
    })
    open({ holidays: HOLIDAYS, oneOffs: [] }, paid)
    const block = await screen.findByRole('region', {
      name: 'The holidays cost about $964 more than usual',
    })
    // The first list says what the two colors are.
    const [gifts, food] = within(within(block).getAllByRole('list')[1]!).getAllByRole('listitem')
    expect(gifts).toHaveTextContent('Gifts+$800')
    // On one scale: food's usual part is half of what gifts cost, its extra a quarter.
    expect(food!.querySelector('.hz-everyday')).toHaveStyle({ width: '50%' })
    expect(food!.querySelector('.hz-fun')).toHaveStyle({ width: '25%' })
    expect(block).toHaveTextContent(
      'Put away $41 a paycheck and the next ones are paid for before they start.',
    )
    expect(screen.getByRole('link', { name: 'Save for them' })).toHaveAttribute(
      'href',
      '/plan?new=purchase&name=Holiday&by=2027-11-20&price=96400',
    )
  })

  it('says so far while they are on, in the budget’s own period', async () => {
    open({ holidays: { ...HOLIDAYS, over: false }, oneOffs: [] })
    expect(
      await screen.findByRole('region', {
        name: 'The holidays have cost you about $964 more than usual so far',
      }),
    ).toHaveTextContent('$41 a month')
  })

  it('lists one-off purchases on their own', async () => {
    open({ holidays: null, oneOffs: [COUCH] })
    const block = await screen.findByRole('region', { name: 'Not your usual spending' })
    expect(within(block).getByRole('listitem')).toHaveTextContent('Big Couch Co Nov 10$900')
  })

  it('shows nothing when nothing stood out', async () => {
    const { container, server } = open({ holidays: null, oneOffs: [] })
    await waitFor(() => expect(server.actions('get_unusual_spending')).toHaveLength(1))
    expect(container).toBeEmptyDOMElement()
  })
})
