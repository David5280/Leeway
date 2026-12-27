// The big things of a year on its page: what they come to, reading one out,
// and the biggest opening their merchant. Every name and amount is made up.

import { fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { BigThings as Data } from '../../../../server/src/domain/bigThings'
import { fakeServer, renderSignedIn } from '../../test/fake'
import { BigThings } from './BigThings'

const things = [
  { id: 'tv', accountId: 'card', name: 'Big TV Store', date: '2026-01-20', amountCents: 25_000 },
  { id: 'trip', accountId: 'card', name: 'Acme Air', date: '2026-03-02', amountCents: 75_000 },
]
const TWO: Data = { leastCents: 20_000, totalCents: 100_000, aMonthCents: 45_000, things }

const open = (data: Data, route?: string) => {
  const server = fakeServer({ get_big_things: () => data })
  renderSignedIn(<BigThings year={2026} />, { route })
  return server
}

describe('BigThings', () => {
  it('says what they come to, in how many months, and what to leave room for', async () => {
    const server = open(TWO)
    const heading = await screen.findByRole('heading', { name: '$1,000 went on 2 big things' })
    const part = within(heading.closest('section')!)
    expect(part.getByText(/different months/)).toHaveTextContent(
      'They came in 2 different months, about $450 a month to leave room for.',
    )
    expect(part.getByText(/or more/)).toHaveTextContent('Each cost $200 or more.')
    expect(server.actions('get_big_things')).toEqual([{ year: 2026 }])
    // The tallest is named in the drawing.
    expect(document.querySelector('svg text')).toHaveTextContent('Acme Air $750')
  })

  it('comes into view for a link that points at it', async () => {
    const scroll = (Element.prototype.scrollIntoView = vi.fn())
    open(TWO, '/spending/year#big-things')
    await screen.findByRole('heading', { name: /big things$/ })
    expect(scroll).toHaveBeenCalledOnce()
  })

  it('reads out the one moved to, and fades the rest', async () => {
    open(TWO)
    const slider = await screen.findByRole('slider', { name: 'The big thing to look at' })
    expect(slider).toHaveAttribute('aria-valuetext', 'Big TV Store, Jan 20')
    fireEvent.change(slider, { target: { value: '1' } })
    expect(screen.getByText(/of them all/)).toHaveTextContent(
      'Mar 2: $750 at Acme Air, 75% of them all.',
    )
    expect(document.querySelectorAll('.hz-dimmed')).toHaveLength(1)
    const drawing = screen.getByRole('group', { name: 'The big thing to look at' })
    fireEvent.pointerDown(drawing, { clientX: 0 })
    expect(screen.getByText(/of them all/)).toHaveTextContent('Jan 20: $250 at Big TV Store')
  })

  it('lists the biggest first, each opening its merchant', async () => {
    open(TWO)
    const list = await screen.findByRole('list', { name: 'The biggest' })
    const links = within(list).getAllByRole('link')
    expect(links.map((link) => link.textContent)).toEqual([
      'Acme Air Mar 2$750',
      'Big TV Store Jan 20$250',
    ])
    expect(links[0]).toHaveAttribute('href', expect.stringContaining('merchant=trip'))
  })

  it('leaves the monthly figure out while the year is young', async () => {
    open({
      ...TWO,
      aMonthCents: null,
      things: things.map((one) => ({ ...one, date: '2026-01-20' })),
    })
    expect(await screen.findByText(/one month/)).toHaveTextContent(/^They came in one month\.$/)
  })

  it('shows nothing for a year with fewer than two', async () => {
    const server = open({ ...TWO, things: things.slice(1) })
    await vi.waitFor(() => expect(server.actions('get_big_things')).toHaveLength(1))
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
  })
})
