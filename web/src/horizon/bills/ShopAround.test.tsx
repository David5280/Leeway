import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Output } from '../../api/client'
import { fakeServer, renderSignedIn } from '../../test/fake'
import { ShopAround } from './ShopAround'
import { percentMoved } from './shopping'

type Cost = Output<'get_shop_around'>[number]

const insurance = (fields: Partial<Cost> = {}): Cost => ({
  ...{ key: 'acme', name: 'Acme Insurance', kind: 'insurance' },
  ...{ monthlyCents: 30_000, beforeMonthlyCents: 20_000, yearlyCents: 360_000 },
  payments: [
    { date: '2025-12-03', amountCents: 15_000 },
    { date: '2026-01-03', amountCents: 30_000 },
  ],
  ...fields,
})

function show(...costs: Cost[]) {
  const server = fakeServer({ get_shop_around: () => costs })
  const { container } = renderSignedIn(<ShopAround />)
  return { server, container }
}

const rows = async () => within(await screen.findByRole('list')).getAllByRole('listitem')

describe('ShopAround', () => {
  it('says what each costs, how it moved and what a tenth off is', async () => {
    show(insurance(), insurance({ key: 'pine', name: 'Pine Internet', monthlyCents: 15_000 }))
    const [dearer, cheaper] = await rows()
    expect(dearer).toHaveTextContent(
      'Acme Insurance $300 a month50% more than about a year ago, $1,200 more a year. Part of that can be a change you made, like a different car or more cover.$3,600 a year, so 10% off is $360.',
    )
    expect(cheaper).toHaveTextContent('25% less than about a year ago, $600 less a year.')
    expect(cheaper).not.toHaveTextContent('a change you made')
  })

  it('says when it held still, and nothing of a year ago not seen', async () => {
    show(
      insurance({ beforeMonthlyCents: 29_500 }),
      insurance({ key: 'new', beforeMonthlyCents: null }),
    )
    const [same, unseen] = await rows()
    expect(same).toHaveTextContent('About what it was a year ago.')
    expect(unseen).not.toHaveTextContent('year ago')
  })

  it('draws every payment on one scale, from the first month to the last', async () => {
    show(insurance())
    const [row] = await rows()
    const bars = [...row!.querySelectorAll<HTMLElement>('.hz-price-run span')]
    expect(bars.map((bar) => bar.style.height)).toEqual(['50%', '100%'])
    expect(row!.querySelector('.hz-price-ends')).toHaveTextContent('Dec 2025Jan 2026')
  })

  it('is not there with nothing to shop for', async () => {
    const { server, container } = show()
    await waitFor(() => expect(server.actions('get_shop_around')).toHaveLength(1))
    expect(container).toBeEmptyDOMElement()
  })
})

describe('percentMoved', () => {
  it('takes a move of a percent or two for the same price', () => {
    expect(percentMoved(10_000, 10_200)).toBe(0)
    expect(percentMoved(10_000, 10_300)).toBe(3)
    expect(percentMoved(10_000, 9_000)).toBe(-10)
  })
})
