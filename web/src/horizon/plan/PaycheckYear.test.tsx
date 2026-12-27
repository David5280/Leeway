import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { PaycheckYear as Year } from '../../../../server/src/domain/horizon/paycheckYear'
import { fakeServer, renderSignedIn } from '../../test/fake'
import { observerAt } from '../../test/observer'
import { examplePaycheckYear } from '../../test/paycheckYear'
import { PaycheckYear } from './PaycheckYear'

const TITLE = 'Your next year of paychecks'

async function openYear(year: Year | null = examplePaycheckYear()) {
  fakeServer({ get_paycheck_year: () => ({ year }) })
  renderSignedIn(<PaycheckYear />)
  return within(await screen.findByRole('region', { name: TITLE }))
}

/** Moves along to the paycheck at a place, and reads what is said of it. */
function look(part: ReturnType<typeof within>, place: number): string {
  fireEvent.change(part.getByRole('slider'), { target: { value: place } })
  return document.querySelector('.hz-pay-said')!.textContent
}

describe('PaycheckYear', () => {
  it('says what the year leaves, the paycheck with room and the months with one more', async () => {
    await openYear()
    expect(document.querySelector('.hz-pay-said')).toHaveTextContent(
      'Bills and everyday spending leave about $16,200 free over the year. For anything big soon, ' +
        'the Apr 17 paycheck has the most room: $1,250. May and Oct bring an extra paycheck.',
    )
  })

  it('reads out each paycheck, and who helps when one falls short', async () => {
    const part = await openYear()
    expect(look(part, 1)).toBe('Apr 3: $950 free. $450 goes to Car payment.')
    expect(look(part, 2)).toBe(
      'Apr 17: $1,400 free. Nothing is due from it. It keeps $150 for a later one that falls short.',
    )
    expect(look(part, 3)).toBe(
      'May 1: $150 short on its own. $1,550 goes to Rent and Car payment. Earlier paychecks keep $150 for it.',
    )
    expect(part.getByRole('slider')).toHaveAttribute('aria-valuetext', 'May 1')
  })

  it('counts the bills past the first two, and says what is still to find', async () => {
    const bill = { name: 'Taxes', date: '2026-03-21', amountCents: 200_000 }
    const more = { ...bill, billId: 'taxes', accountId: null, estimated: false }
    const part = await openYear(examplePaycheckYear([more, { ...more, name: 'Dentist' }]))
    look(part, 1)
    expect(look(part, 0)).toBe(
      'Mar 20: $3,700 short on its own. $5,100 goes to Taxes, Dentist and 1 more. $3,700 is still to find.',
    )
    expect(part.getByText('Short')).toBeInTheDocument()
  })

  it('names what came once last year and is saved for nowhere, on the paycheck it falls to', async () => {
    const club = { name: 'Club', date: '2026-04-20', amountCents: 40_000, expected: true as const }
    const part = await openYear(examplePaycheckYear([], [club]))
    expect(part.getByText(/^Yearly costs likely to come back/)).toBeInTheDocument()
    expect(part.getAllByRole('listitem').at(-1)).toHaveTextContent('Club, $400 around Apr 20')
    expect(look(part, 2)).toContain('$400 goes to Club.')
    cleanup()
    const without = await openYear()
    expect(without.queryByText(/^Yearly costs likely/)).not.toBeInTheDocument()
  })

  it('writes what each leaves on it where there is room', async () => {
    const drawn = () => [...document.querySelectorAll('text')].map((one) => one.textContent)
    await openYear()
    expect(drawn()).not.toContain('$950')
    cleanup()
    vi.stubGlobal('ResizeObserver', observerAt(1_400))
    await openYear()
    expect(drawn().slice(0, 4)).toEqual(['$300', '$950', '$1,400', '−$150'])
  })

  it('picks the paycheck under the pointer', async () => {
    const part = await openYear()
    const drawing = part.getByRole('group', { name: 'The paycheck to look at' })
    fireEvent.pointerDown(drawing, { clientX: 9_999 })
    expect(document.querySelector('.hz-pay-said')).toHaveTextContent('Mar 5: $950 free.')
  })

  it('says so when the year takes more than it brings', async () => {
    const year = examplePaycheckYear()
    const paychecks = year.paychecks.slice(0, 3).map((one) => ({ ...one, freeCents: -5_000 }))
    await openYear({
      ...year,
      paychecks,
      kept: [],
      freeCents: -15_000,
      extraMonths: ['2026-04-01'],
    })
    expect(document.querySelector('.hz-pay-said')!.textContent).toBe(
      'Bills and everyday spending take $150 more than your paychecks bring over the year. Apr brings an extra paycheck.',
    )
  })

  it.each([null, { ...examplePaycheckYear(), paychecks: [] }])(
    'draws nothing with no paychecks to compare',
    async (year) => {
      const server = fakeServer({ get_paycheck_year: () => ({ year }) })
      renderSignedIn(<PaycheckYear />)
      await expect.poll(() => server.actions('get_paycheck_year')).toHaveLength(1)
      expect(screen.queryByRole('region', { name: TITLE })).not.toBeInTheDocument()
    },
  )
})
