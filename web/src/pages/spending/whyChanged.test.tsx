import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { driversOf, EATING_OUT_UP, GROCERIES_DOWN } from '../../test/drivers'
import { fakeServer, renderSignedIn } from '../../test/fake'
import { WhyChangedCard } from './WhyChanged'

async function show(changeCents: number) {
  fakeServer({
    get_spending_drivers: () => driversOf(changeCents, [EATING_OUT_UP, GROCERIES_DOWN]),
  })
  renderSignedIn(<WhyChangedCard />)
  return screen.findByRole('region', { name: 'Why it changed' })
}

describe("Spending's Why it changed", () => {
  it('tells buying more often from paying more, and opens each category', async () => {
    const card = await show(8_000)
    expect(card).toHaveTextContent('Everyday spending is up $80 a month.')
    expect(card).toHaveTextContent('The last 8 ordinary weeks beside the 8 before.')
    const [out, groceries] = within(card).getAllByRole('listitem')
    expect(out).toHaveTextContent('Eating out+$1209 purchases a month, was 6. $24 each, was $21.')
    expect(out!.querySelector('.change-lane .change-often')).toHaveStyle({ width: '75%' })
    expect(within(out!).getByRole('link')).toHaveAttribute('href', '/spending/eating-out')
    // Fewer trips and dearer ones pull apart, so it reaches both ways.
    const [less, more] = groceries!.querySelectorAll('.change-lane > span')
    expect(less!.querySelector('.change-often')).toBeInTheDocument()
    expect(more!.querySelector('.change-price')).toBeInTheDocument()
  })

  it('gives credit for a fall', async () => {
    expect(await show(-30_000)).toHaveTextContent('Everyday spending is down $300 a month.')
  })

  it('says so when the whole held steady', async () => {
    expect(await show(500)).toHaveTextContent('Everyday spending holds steady, but parts moved.')
  })

  it.each([null, driversOf(0, []).change])(
    'shows nothing with nothing to compare',
    async (change) => {
      const server = fakeServer({ get_spending_drivers: () => ({ change }) })
      renderSignedIn(<WhyChangedCard />)
      await expect.poll(() => server.actions('get_spending_drivers')).toHaveLength(1)
      expect(screen.queryByRole('region')).not.toBeInTheDocument()
    },
  )
})
