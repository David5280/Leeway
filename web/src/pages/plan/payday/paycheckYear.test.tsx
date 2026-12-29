import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { PaycheckYear } from '../../../../../server/src/domain/horizon/paycheckYear'
import { fakeServer, renderSignedIn } from '../../../test/fake'
import { examplePaycheckYear } from '../../../test/paycheckYear'
import { PaycheckYearCard } from './PaycheckYearCard'

function show(year: PaycheckYear | null) {
  const server = fakeServer({ get_paycheck_year: () => ({ year }) })
  return { server, ...renderSignedIn(<PaycheckYearCard />) }
}

const card = () => screen.findByRole('region', { name: 'Your next year of paychecks' })
const bars = (part: HTMLElement) => [...part.querySelectorAll('g > rect')]

describe('Your next year of paychecks, on Plan', () => {
  it('says what the year leaves and draws each paycheck, short ones below the line', async () => {
    const club = { name: 'Club', date: '2026-04-20', amountCents: 40_000, expected: true as const }
    const year = examplePaycheckYear([], [club])
    show(year)
    const part = await card()
    expect(part).toHaveTextContent('Bills and everyday spending leave about $15,800 free')
    expect(part).toHaveTextContent('May and Oct bring an extra paycheck.')
    expect(within(part).getByRole('listitem')).toHaveTextContent('Club, $400 around Apr 20')
    expect(bars(part).map((bar) => bar.getAttribute('fill') === 'var(--tone-problem)')).toEqual(
      year.paychecks.map((one) => one.freeCents < 0),
    )
    expect(within(part).getByRole('img')).toHaveAccessibleDescription(/^Mar 20: \$300\. Apr 3: /)
  })

  it('reads out the paycheck under a finger, free or short', async () => {
    show(examplePaycheckYear())
    const part = await card()
    const hit = within(part).getByTestId('chart-hit')
    const readAt = (clientX: number) => {
      fireEvent.pointerMove(hit, { clientX })
      return part.querySelector('.chart-readout')
    }
    expect(readAt(0)).toHaveTextContent('Mar 20$300 free')
    expect(readAt(115)).toHaveTextContent('Apr 17$1,400 freeNothing due from it')
    expect(readAt(130)).toHaveTextContent(/^May 1\$150 short\$1,550 in bills$/)
  })

  it('is not there with no paychecks to compare', async () => {
    const { server, container } = show(null)
    await waitFor(() => expect(server.actions('get_paycheck_year')).toHaveLength(1))
    expect(container).toBeEmptyDOMElement()
  })
})
