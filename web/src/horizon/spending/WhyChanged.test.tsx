import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { SpendingDriver } from '../../../../server/src/domain/spendingDrivers'
import { fakeServer, renderSignedIn } from '../../test/fake'
import { WhyChanged } from './WhyChanged'

const EATING_OUT: SpendingDriver = {
  ...{ categoryId: 'eating-out', name: 'Eating out', changeCents: 12_000 },
  ...{ oftenCents: 9_000, priceCents: 3_000 },
  ...{ now: { count: 17, eachCents: 2_400 }, before: { count: 11, eachCents: 2_100 } },
}
const GROCERIES: SpendingDriver = {
  ...{ categoryId: 'groceries', name: 'Groceries', changeCents: -4_000 },
  ...{ oftenCents: -6_000, priceCents: 2_000 },
  ...{ now: { count: 11, eachCents: 6_010 }, before: { count: 11, eachCents: 5_990 } },
}

async function show(changeCents: number, drivers = [EATING_OUT, GROCERIES]) {
  const since = { now: '2026-09-22', before: '2026-07-28' }
  fakeServer({
    get_spending_drivers: () => ({ change: { days: 56, since, changeCents, drivers } }),
  })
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
