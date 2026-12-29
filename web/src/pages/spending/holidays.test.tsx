import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { UnusualSpending } from '../../../../server/src/domain/unusualSpending'
import { fakeServer, renderSignedIn } from '../../test/fake'
import { fund, fundsView } from '../../test/funds'
import { HOLIDAYS, SAVING } from '../../test/holidays'
import { HolidaysCard } from './Holidays'

function show(holidays: UnusualSpending['holidays']) {
  const server = fakeServer({
    get_unusual_spending: () => ({ holidays, oneOffs: [] }),
    list_sinking_funds: () => fundsView([], [SAVING]),
    add_sinking_fund: () => fund(SAVING),
  })
  return { server, ...renderSignedIn(<HolidaysCard />) }
}

const card = () => screen.findByRole('region', { name: 'What the holidays cost' })

describe("Spending's What the holidays cost", () => {
  it('says how much more than usual, where, and saves for the next ones in one press', async () => {
    const { server } = show(HOLIDAYS)
    expect(await card()).toHaveTextContent('About $964 more than usual.')
    const [gifts, food] = within(await card()).getAllByRole('listitem')
    expect(gifts).toHaveTextContent('Gifts+$800')
    // On one scale: food's usual part is half of what gifts cost, its extra a quarter.
    expect(food!.querySelector('.holiday-usual')).toHaveStyle({ width: '50%' })
    expect(food!.querySelector('.holiday-extra')).toHaveStyle({ width: '25%' })
    await userEvent.click(await screen.findByRole('button', { name: 'Save for them' }))
    expect(await screen.findByText(/Started/)).toBeVisible()
    expect(server.actions('add_sinking_fund')).toHaveLength(1)
  })

  it('says so far while they are on, and leaves the next ones for after', async () => {
    const { server } = show({ ...HOLIDAYS, over: false })
    expect(await card()).toHaveTextContent('About $964 more than usual so far.')
    expect(server.actions('list_sinking_funds')).toHaveLength(0)
  })

  it('is not there when they cost about the usual', async () => {
    const { server, container } = show(null)
    await waitFor(() => expect(server.actions('get_unusual_spending')).toHaveLength(1))
    expect(container).toBeEmptyDOMElement()
  })
})
