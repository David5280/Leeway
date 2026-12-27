import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeServer, renderSignedIn } from '../../test/fake'
import { exampleHorizon, usualLeaving } from '../../test/horizon'
import { exampleLately } from '../../test/spendingLately'
import type { Horizon } from '../outcome'
import { Closer } from './Closer'

/** The example, whose usual month leaves this much after $600 of big purchases and $270 sent away. */
function livedOn(monthlyCents: number): Horizon {
  const horizon = exampleHorizon()
  const usual = usualLeaving(monthlyCents, { bigCents: 60_000, sentAwayCents: 27_000 })
  return { ...horizon, ahead: { ...horizon.ahead!, usual } }
}

function show(horizon: Horizon, lately = exampleLately(), route = '/plan/cards') {
  const server = fakeServer({
    get_spending_lately: () => lately,
    get_avoidable_fees: () => ({ since: '2025-03-10', totalCents: 0, fees: [] }),
  })
  renderSignedIn(<Closer horizon={horizon} />, { route })
  return { server, user: userEvent.setup() }
}

const section = () => screen.findByRole('region', { name: 'What would bring it closer' })
const press = (name: RegExp) => screen.findByRole('button', { name })
const drawing = () => screen.getByRole('img', { name: /^Debt gone/ })
const legend = async () =>
  within(await section())
    .getAllByRole('listitem')
    .map((item) => item.textContent)

describe('Closer', () => {
  it('lists each change with what it frees and does, and starts with all of them', async () => {
    show(livedOn(60_000))
    expect(await press(/^A quarter less on Eating out/)).toHaveAttribute('aria-pressed', 'false')
    expect(await press(/^Half the big fun purchases/)).toHaveTextContent(
      /\$300 a month, \d+ months sooner, saves \$\d+/,
    )
    expect(await legend()).toEqual(expect.arrayContaining(['As you spend now', 'With all 4']))
    expect(await section()).toHaveTextContent(/That frees \$\d+ a month and saves \$[\d,]+ of/)
  })

  it('comes into view for a link that points at it', async () => {
    const scroll = (Element.prototype.scrollIntoView = vi.fn())
    show(livedOn(60_000), exampleLately(), '/plan/cards#closer')
    await section()
    expect(scroll).toHaveBeenCalledOnce()
  })

  it('adds up the ones picked, and lets go of one pressed again', async () => {
    const { user } = show(livedOn(60_000))
    await user.click(await press(/^Half the big fun purchases/))
    expect(await legend()).toContain('With the one you picked')
    expect(await section()).toHaveTextContent('That frees $300 a month')
    await user.click(await press(/^Stop sending money/))
    expect(await legend()).toContain('With the 2 you picked')
    expect(await section()).toHaveTextContent('That frees $570 a month')
    await user.click(await press(/^Half the big fun purchases/))
    expect(await section()).toHaveTextContent('That frees $270 a month')
  })

  it('links to what the changes shown are made of, where a page has it', async () => {
    const { user } = show(livedOn(60_000))
    await press(/^A quarter less on Eating out/)
    expect(await section()).toHaveTextContent(
      'See where it comes from: the year’s big purchases, Eating out and Clothes.',
    )
    expect(screen.getByRole('link', { name: 'the year’s big purchases' })).toHaveAttribute(
      'href',
      '/spending/year#big-things',
    )
    await user.click(await press(/^Half the big fun purchases/))
    expect(await section()).toHaveTextContent('See where it comes from: the year’s big purchases.')
    await user.click(await press(/^Half the big fun purchases/))
    await user.click(await press(/^Stop sending money/))
    expect(await section()).not.toHaveTextContent('See where it comes from')
  })

  it('draws both ways down to the month each is gone, the sooner date under the line', async () => {
    show(livedOn(60_000))
    await section()
    const [now, then] = [...drawing().querySelectorAll('g')].map((way) => ({
      x: Number(way.querySelector('circle')!.getAttribute('cx')),
      name: Number(way.querySelector('text')!.getAttribute('y')),
    }))
    expect(then!.x).toBeLessThan(now!.x)
    expect(then!.name).toBeGreaterThan(now!.name)
    expect(drawing()).toHaveTextContent('after today’s payment')
  })

  it('says what is enough to get there when the usual pace never does', async () => {
    show(livedOn(-10_000))
    expect(await press(/^Half the big fun purchases/)).toHaveTextContent('enough to get there')
    expect(await press(/^A quarter less on Clothes/)).toHaveTextContent('not enough on its own')
    expect(drawing()).toHaveAccessibleName(/As you spend now: Not at this pace/)
    expect(drawing().querySelectorAll('circle')).toHaveLength(1)
  })

  it('draws neither ending when no change is enough', async () => {
    show(livedOn(-900_000))
    expect(await press(/^Half the big fun purchases/)).toHaveTextContent('not enough on its own')
    expect(drawing().querySelectorAll('circle')).toHaveLength(0)
    expect(await section()).toHaveTextContent(/That frees \$\d+ a month\./)
  })

  it('compares with the plan until a usual month is known', async () => {
    const horizon = exampleHorizon()
    const { choice } = horizon.ahead!
    const unpaid = { ...horizon.ahead!, choice: { ...choice, toCardsCents: 0 } }
    show({ ...horizon, ahead: unpaid })
    expect(await press(/^A quarter less on Eating out/)).toBeVisible()
    expect(await legend()).toContain('On your plan')
    expect(drawing()).toHaveTextContent('owed now')
  })

  it('is not there with nothing worth changing', async () => {
    const { server } = show(exampleHorizon(), exampleLately({ categories: [] }))
    await waitFor(() => expect(server.actions('get_spending_lately')).toHaveLength(1))
    expect(screen.queryByRole('region')).toBeNull()
  })
})
