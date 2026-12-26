import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { Bill } from '../../api/client'
import { fakeServer, renderSignedIn } from '../../test/fake'
import { exampleHorizon } from '../../test/horizon'
import { bill } from '../../test/planning'
import type { Horizon } from '../outcome'
import { Repeating } from './Repeating'

const BILLS = [
  bill({ id: 'tv', name: 'TV', amountCents: 2_000, anchorDate: '2026-11-28' }),
  bill({
    id: 'gym',
    name: 'Gym',
    amountCents: 8_000,
    anchorDate: '2026-11-05',
    // Tracked since before it was due, with no payment seen.
    trackedOn: '2026-10-01',
  }),
]

function openRepeating(bills: Bill[] = BILLS, horizon: Horizon | undefined = exampleHorizon()) {
  const monthlyCents = bills.reduce((sum, one) => sum + one.monthlyCents, 0)
  const server = fakeServer({
    list_bills: () => ({ bills, monthlyCents, subscriptionsMonthlyCents: 0 }),
  })
  renderSignedIn(<Repeating horizon={horizon} />)
  return server
}

const repeats = () => screen.findByRole('region', { name: /^What repeats/ })
const row = async (name: RegExp) => within(await repeats()).getByRole('button', { name })

describe('what repeats', () => {
  it('says what it all comes to in a year, the most first', async () => {
    openRepeating()
    expect(await repeats()).toHaveAccessibleName('What repeats costs you $1,200 a year')
    const [gym, tv] = within(await repeats()).getAllByRole('button')
    expect(gym).toHaveTextContent('Gym$960No payment found yet')
    expect(gym!.querySelector('small')).toHaveClass('hz-tone-owe')
    expect(tv).toHaveTextContent('TV$240')
    expect(tv!.querySelector('.hz-bar')).toHaveStyle({ width: '25%' })
    expect(within(await repeats()).getByRole('link')).toHaveAttribute('href', '/spending/bills')
  })

  it('shows what life without one would do, and closes again', async () => {
    openRepeating()
    await userEvent.click(await row(/Gym/))
    expect(await repeats()).toHaveTextContent('$80 less a month goes to your list instead.')
    expect(await repeats()).toHaveTextContent('by age 65')
    await userEvent.click(await row(/TV/))
    expect(await row(/Gym/)).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(await row(/TV/))
    expect(await repeats()).not.toHaveTextContent('less a month')
  })

  it('promises nothing before there is a plan to compare with', async () => {
    fakeServer({
      list_bills: () => ({ bills: BILLS, monthlyCents: 10_000, subscriptionsMonthlyCents: 0 }),
    })
    renderSignedIn(<Repeating horizon={undefined} />)
    await userEvent.click(await row(/Gym/))
    expect(await repeats()).not.toHaveTextContent('less a month')
  })

  it('shows nothing with no bills tracked', async () => {
    const server = openRepeating([])
    await waitFor(() => expect(server.actions('list_bills')).toHaveLength(1))
    expect(screen.queryByRole('region')).toBeNull()
  })
})
