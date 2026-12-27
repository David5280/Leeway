import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { UnusualSpending } from '../../../server/src/domain/unusualSpending'
import type { Settings } from '../api/client'
import { fakeServer, renderSignedIn, settingsWith } from '../test/fake'
import { fund, fundsView, suggestion } from '../test/funds'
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
}
const COUCH = { name: 'Big Couch Co', date: '2026-11-10', amountCents: 90_000, categoryId: null }

/** The saving Plan suggests for them, at a share that is easy to spot. */
const SAVING = {
  ...suggestion({ name: 'Holidays', amountCents: 96_400, dueDate: '2027-11-20' }),
  ...{ key: 'holidays', basis: 'holidays' as const, perPeriodCents: 4_100 },
}

function open(found: UnusualSpending, suggestions = [SAVING], settings?: Settings) {
  const server = fakeServer({
    get_unusual_spending: () => found,
    list_sinking_funds: () => fundsView([], suggestions),
    add_sinking_fund: () => fund(SAVING),
  })
  const page = renderSignedIn(<Unusual />, { settings })
  return { ...page, server }
}

describe('Unusual', () => {
  it('shows what the holidays cost over usual, and what makes the next ones easy', async () => {
    const paid = settingsWith({
      period: { kind: 'paycheck', frequency: 'biweekly', anchorDate: '2026-12-18' },
    })
    open({ holidays: HOLIDAYS, oneOffs: [] }, [SAVING], paid)
    const block = await screen.findByRole('region', {
      name: 'The holidays cost about $964 more than usual',
    })
    // The first list says what the two colors are.
    const [gifts, food] = within(within(block).getAllByRole('list')[1]!).getAllByRole('listitem')
    expect(gifts).toHaveTextContent('Gifts+$800')
    // On one scale: food's usual part is half of what gifts cost, its extra a quarter.
    expect(food!.querySelector('.hz-everyday')).toHaveStyle({ width: '50%' })
    expect(food!.querySelector('.hz-fun')).toHaveStyle({ width: '25%' })
    await waitFor(() =>
      expect(block).toHaveTextContent(
        'Put away $41 a paycheck all year and the next ones pay for themselves.',
      ),
    )
  })

  it('starts the saving Plan suggests in one press', async () => {
    const { server } = open({ holidays: HOLIDAYS, oneOffs: [] })
    await userEvent.click(await screen.findByRole('button', { name: 'Save for them' }))
    expect(await screen.findByText(/Started/)).toBeVisible()
    expect(server.actions('add_sinking_fund')).toEqual([
      {
        ...{ name: 'Holidays', amountCents: 96_400, cadence: 'year', dueDate: '2027-11-20' },
        sourceKey: 'holidays',
      },
    ])
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('offers nothing once they are saved for', async () => {
    const { server } = open({ holidays: HOLIDAYS, oneOffs: [] }, [])
    await waitFor(() => expect(server.actions('list_sinking_funds')).toHaveLength(1))
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('says so far while they are on, and leaves the next ones for after', async () => {
    const { server } = open({ holidays: { ...HOLIDAYS, over: false }, oneOffs: [] })
    await screen.findByRole('region', {
      name: 'The holidays have cost you about $964 more than usual so far',
    })
    expect(server.actions('list_sinking_funds')).toHaveLength(0)
    expect(screen.queryByRole('button')).toBeNull()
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
