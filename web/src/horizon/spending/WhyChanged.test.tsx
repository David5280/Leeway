import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { fakeServer, renderSignedIn } from '../../test/fake'
import { driversOf, EATING_OUT_UP, GROCERIES_DOWN } from '../../test/drivers'
import { WhyChanged } from './WhyChanged'

async function show(changeCents: number, drivers = [EATING_OUT_UP, GROCERIES_DOWN]) {
  fakeServer({ get_spending_drivers: () => driversOf(changeCents, drivers) })
  renderSignedIn(<WhyChanged />)
  return screen.findByRole('region')
}

/** Each drawn part of a row, as its side, its color and its length. */
const drawn = (row: HTMLElement) =>
  [...row.querySelectorAll('.hz-both-ways > span')].flatMap((side, i) =>
    [...side.children].map((bar) => [
      i === 0 ? 'less' : 'more',
      bar.classList.item(1),
      (bar as HTMLElement).style.width,
    ]),
  )

describe('WhyChanged', () => {
  it('says how much, and splits each change into how often and what each costs', async () => {
    const part = await show(8_000)
    expect(part).toHaveAccessibleName('Everyday spending is up $80 a month')
    expect(part).toHaveTextContent('The last 8 ordinary weeks beside the 8 before.')
    const [out, groceries] = within(part).getAllByRole('listitem').slice(2)
    expect(out).toHaveTextContent('Eating out+$1209 purchases a month, was 6. $24 each, was $21.')
    expect(groceries).toHaveTextContent('Groceries−$406 purchases a month, as before. $60 each.')
    expect(drawn(out!)).toEqual([
      ['more', 'hz-everyday', '75%'],
      ['more', 'hz-fun', '25%'],
    ])
    // Fewer trips and dearer ones pull apart, so it reaches both ways.
    expect(drawn(groceries!)).toEqual([
      ['less', 'hz-everyday', '50%'],
      ['more', 'hz-fun', expect.stringMatching(/^16\.6/)],
    ])
  })

  it('gives credit for a fall', async () => {
    expect(await show(-30_000)).toHaveAccessibleName('Everyday spending is down $300 a month')
  })

  it('says so when the whole held steady', async () => {
    expect(await show(500)).toHaveAccessibleName('Everyday spending holds steady, but parts moved')
  })

  it.each([null, { days: 56, since: { now: '', before: '' }, changeCents: 0, drivers: [] }])(
    'shows nothing when there is nothing to compare',
    async (change) => {
      const server = fakeServer({ get_spending_drivers: () => ({ change }) })
      renderSignedIn(<WhyChanged />)
      await expect.poll(() => server.actions('get_spending_drivers')).toHaveLength(1)
      expect(screen.queryByRole('region')).not.toBeInTheDocument()
    },
  )
})
