import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { failing, fakeServer, renderSignedIn } from '../../test/fake'
import { fund, fundsView, suggestion } from '../../test/funds'
import { exampleHorizon } from '../../test/horizon'
import { SaveYearly } from './SaveYearly'

const CLUB = suggestion({ key: 'club', name: 'Club', amountCents: 60_000 })
const HOLIDAYS = suggestion({ key: 'holidays', name: 'Holidays', amountCents: 180_000 })
/** A yearly bill, which the plan pays when it comes. */
const TRACKED = suggestion({ key: 'bill:b', billId: 'b', name: 'Insurance', amountCents: 90_000 })

/** The example plan with this much free a month, and these costs with nothing saved for them. */
function show(monthlyCents: number, suggestions = [CLUB, HOLIDAYS, TRACKED]) {
  const { today, ahead } = exampleHorizon()
  const { facts, choice } = ahead!
  const server = fakeServer({
    list_sinking_funds: () => fundsView([], suggestions),
    add_sinking_fund: () => fund(CLUB),
  })
  const plan = { choice, facts: { ...facts, monthlyCents } }
  const page = renderSignedIn(<SaveYearly today={today} unsavedCents={20_000} ahead={plan} />)
  return { ...page, server }
}

const said = async () => (await screen.findByText(/^Your plan pays for/)).textContent

describe('SaveYearly', () => {
  it('names what the plan pays as it comes, what saving takes, and how the date moves', async () => {
    show(110_000)
    expect(await said()).toMatch(
      /^Your plan pays for Club and Holidays in the month each comes\. Saving \$200 a month spreads them out, and your debt is paid off in \w+ \d{4} instead of \w+ \d{4}\.$/,
    )
  })

  it('starts saving for all of them in one press, tracked bills aside', async () => {
    const { server } = show(110_000)
    await userEvent.click(await screen.findByRole('button', { name: 'Save for all 2' }))
    await waitFor(() => expect(server.actions('list_sinking_funds')).toHaveLength(2))
    expect(server.actions('add_sinking_fund')).toEqual([
      expect.objectContaining({ name: 'Club', sourceKey: 'club' }),
      expect.objectContaining({ name: 'Holidays', sourceKey: 'holidays' }),
    ])
  })

  it('gives no date the budgets have no room for', async () => {
    show(15_000, [CLUB])
    expect(await said()).toBe(
      'Your plan pays for Club in the month it comes. Saving $200 a month spreads it out.',
    )
    expect(screen.getByRole('button', { name: 'Save for it' })).toBeEnabled()
  })

  it('has nothing to offer once each is saved for or waved off', async () => {
    const { container, server } = show(110_000, [TRACKED])
    await waitFor(() => expect(server.actions('list_sinking_funds')).toHaveLength(1))
    expect(container).toBeEmptyDOMElement()
  })

  it('says so when one could not be added', async () => {
    const { today, ahead } = exampleHorizon()
    fakeServer(
      { list_sinking_funds: () => fundsView([], [CLUB]) },
      { '/api/actions/add_sinking_fund': failing('Try again soon.') },
    )
    renderSignedIn(<SaveYearly today={today} unsavedCents={20_000} ahead={ahead!} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Save for it' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Try again soon.')
  })
})
