import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { lookAtUsual } from '../../../../server/src/domain/horizon/ahead'
import { forecastOf, type Forecast } from '../../../../server/src/domain/horizon/forecast'
import { fakeServer, renderSignedIn } from '../../test/fake'
import { forecastOn } from '../../test/forecast'
import { exampleHorizon, usualLeaving } from '../../test/horizon'
import type { Horizon } from '../outcome'
import { DateMoves } from './DateMoves'

/** The example, on Mar 10, 2026, whose usual month leaves this much. */
function livedOn(monthlyCents: number): Horizon {
  const horizon = exampleHorizon()
  const { facts, choice } = horizon.ahead!
  const usual = {
    ...usualLeaving(monthlyCents),
    plan: lookAtUsual(facts, monthlyCents, choice),
  }
  return { ...horizon, ahead: { ...horizon.ahead!, usual } }
}
const NOW = livedOn(81_000)
const { plan, usual, owedCents } = forecastOf(NOW)!
/** The usual pace's date now, some months later. */
const usualPlus = (months: number) => {
  const [year, month] = usual!.cards!.split('-').map(Number)
  const all = year! * 12 + month! - 1 + months
  return `${Math.floor(all / 12)}-${String((all % 12) + 1).padStart(2, '0')}-01`
}

function show(was: Partial<Forecast>, horizon = NOW, day = '2026-02-10') {
  const server = fakeServer({ get_forecast_history: () => [forecastOn(day, NOW, was)] })
  renderSignedIn(<DateMoves horizon={horizon} />)
  return server
}

const section = () => screen.findByRole('region', { name: 'Is your date getting closer?' })

describe('DateMoves', () => {
  it('says how much sooner the usual pace gets there, and what brought it closer', async () => {
    show({
      owedCents: owedCents + 90_000,
      usualMonthlyCents: 69_000,
      usual: { cards: usualPlus(3) },
    })
    const said = await section()
    expect(within(said).getByText('Yes, 3 months sooner')).toHaveClass('hz-tone-save')
    expect(said).toHaveTextContent(
      /On Feb 10, your usual pace had your debt gone in \w+ \d{4}\. Now it is \w+ \d{4}\./,
    )
    const [owed, leaves] = within(said).getAllByRole('listitem').slice(0, 2)
    expect(owed).toHaveTextContent('You owe$900 less')
    expect(within(owed!).getByText(/less/)).toHaveClass('hz-tone-save')
    expect(leaves).toHaveTextContent('A usual month leaves$120 more')
  })

  it('says so plainly when it went the other way', async () => {
    show({ owedCents: owedCents - 50_000, usual: { cards: usualPlus(-1) } })
    const said = await section()
    expect(within(said).getByText('No, 1 month later')).toHaveClass('hz-tone-owe')
    expect(within(said).getByText('$500').closest('strong')).toHaveClass('hz-tone-owe')
    expect(said).toHaveTextContent('A usual month leavesthe same')
  })

  it('goes by the plan when a usual month could not be told then', async () => {
    show({ usualMonthlyCents: null, usual: null, planMonthlyCents: 100_000 })
    const said = await section()
    expect(said).toHaveTextContent('About the same')
    expect(said).toHaveTextContent('On Feb 10, your plan had')
    expect(said).toHaveTextContent('Your budgets leave a month$100 more')
  })

  it('says when there is a date at last, and when there no longer is one', async () => {
    show({ usual: null, usualMonthlyCents: -10_000 })
    expect(await section()).toHaveTextContent(
      'Yes, there is a date nowOn Feb 10, your usual pace had no date in sight.',
    )
  })

  it('says when the date is lost, or was never there', async () => {
    show({}, livedOn(-5_000))
    expect(await section()).toHaveTextContent(/^.*No, there is no date now.*Now there is none\./)
  })

  it('draws each week and today, the later date named over its dot', async () => {
    show({})
    const drawing = within(await section()).getByRole('img', {
      name: /^When your cards are paid off at your usual/,
    })
    expect(drawing.querySelectorAll('circle')).toHaveLength(4)
    const [pace, planned] = [...drawing.querySelectorAll('g')].map((line) => ({
      dot: Number(line.querySelector('circle:last-of-type')!.getAttribute('cy')),
      name: Number(line.querySelector('text')!.getAttribute('y')),
    }))
    expect(plan.cards! < usual!.cards!).toBe(true)
    expect(pace!.dot).toBeLessThan(planned!.dot)
    expect(pace!.name).toBeLessThan(pace!.dot)
    expect(planned!.name).toBeGreaterThan(planned!.dot)
  })

  it('waits until a forecast is a week old', async () => {
    const server = show({}, NOW, '2026-03-05')
    await waitFor(() => expect(server.actions('get_forecast_history')).toHaveLength(1))
    expect(screen.queryByRole('region')).toBeNull()
  })
})
