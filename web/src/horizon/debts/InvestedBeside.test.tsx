import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { sellToPay } from '../../../../server/src/domain/horizon/sellToPay'
import { fakeServer, renderSignedIn } from '../../test/fake'
import { exampleHorizon, usualLeaving } from '../../test/horizon'
import type { Horizon } from '../outcome'
import { InvestedBeside } from './InvestedBeside'

/** $200 a month left for a card that charges 28%. */
function owing(change: Partial<NonNullable<Horizon['ahead']>['facts']> = {}): Horizon {
  const horizon = exampleHorizon()
  const { facts } = horizon.ahead!
  const ahead = { ...horizon.ahead!, usual: usualLeaving(20_000) }
  return { ...horizon, ahead: { ...ahead, facts: { ...facts, ...change } } }
}

function show(
  horizon: Horizon,
  {
    investedCents = 100_000,
    gainCents = 0,
  }: { investedCents?: number; gainCents?: number | null } = {},
) {
  const paid = horizon.ahead && sellToPay(horizon.ahead, investedCents, 6)
  const server = fakeServer({
    get_invested_beside_debt: () => ({
      ...{ investedCents, gainCents, returnPercent: 6, paid },
      lossCountsBy: (gainCents ?? 0) < 0 ? '2026-12-31' : null,
    }),
  })
  renderSignedIn(<InvestedBeside horizon={horizon} />)
  return server
}

const section = () => screen.findByRole('region', { name: 'Your investments beside your debt' })
const sell = (cents: number) =>
  fireEvent.change(screen.getByRole('slider'), { target: { value: String(cents) } })
const bars = (row: HTMLElement) =>
  [...row.querySelectorAll<HTMLElement>('.hz-bar')].map((bar) => parseFloat(bar.style.width))

/** Asked and answered, and nothing drawn. */
async function drawsNothing(server: ReturnType<typeof show>) {
  await waitFor(() => expect(server.actions('get_invested_beside_debt')).toHaveLength(1))
  await waitFor(() => expect(screen.queryByRole('region')).toBeNull())
}

describe('InvestedBeside', () => {
  it('sets what is certain beside what might be, and when the debt would be gone', async () => {
    show(owing())
    const said = await section()
    expect(said).toHaveTextContent(
      /Paid to your debt, this saves about \$[\d,]+ in interest if you keep to your budgets\. Left invested that long, it might earn \$[\d,]+ to \$[\d,]+\. Your debt is gone in \w+ \d{4}, (a month|\d+ months) sooner\. If spending stays as it is, the debt lasts until \w+ \d{4}, so it saves about \$[\d,]+, beside \$[\d,]+ to \$[\d,]+ left invested\./,
    )
    expect(said).toHaveTextContent(
      /What the same money does by \w+ \d{4}, when your debt is gone on your budgets\./,
    )
    const [paid, left] = within(said).getAllByRole('listitem')
    expect(bars(paid!)).toEqual([100])
    const [low, more] = bars(left!)
    expect(low! + more!).toBeLessThan(100)
  })

  it('follows the slider down to keeping all of it', async () => {
    show(owing())
    const said = await section()
    sell(50_000)
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', '$500')
    const [paid] = within(said).getAllByRole('listitem')
    expect(bars(paid!)[0]).toBeLessThan(100)
    sell(0)
    expect(said).toHaveTextContent('All of it stays invested.')
    expect(bars(paid!)).toEqual([0])
  })

  it('says no date when the debt ends in the same month', async () => {
    show(owing())
    const said = await section()
    sell(2_000)
    expect(said).not.toHaveTextContent('Your debt is gone in')
  })

  it('says only the budgets while the usual spending is not known', async () => {
    const horizon = owing()
    show({ ...horizon, ahead: { ...horizon.ahead!, usual: null } })
    expect(await section()).not.toHaveTextContent('If spending stays')
  })

  it('says what a sale can mean for taxes', async () => {
    show(owing(), { gainCents: 12_300 })
    expect(await section()).toHaveTextContent('All of it is up $123 on what you paid')
  })

  it('says a loss can lower them', async () => {
    show(owing(), { gainCents: -4_500 })
    expect(await section()).toHaveTextContent(
      'All of it is down $45 on what you paid. Sold by Dec 31, a loss can lower this year’s taxes.',
    )
  })

  it.each([null, 0])('warns of tax with no gain to name: %s', async (gainCents) => {
    show(owing(), { gainCents })
    expect(await section()).toHaveTextContent('Selling something that went up can bring tax')
  })

  it('is not there for too little to matter, or with nothing to compare', async () => {
    await drawsNothing(show(owing(), { investedCents: 1_000 }))
  })

  it('is not there without a plan', async () => {
    await drawsNothing(show(exampleHorizon({ ahead: null })))
  })

  it('leaves an owner who pays only the minimums to it', async () => {
    await drawsNothing(show(owing({ minimumsOnly: true })))
  })

  it('is not there when investing might do better', async () => {
    const debts = owing().ahead!.facts.debts.map((debt) => ({ ...debt, aprBps: 500 }))
    await drawsNothing(show(owing({ debts }), { investedCents: 400_000 }))
  })
})
