import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ShopCost } from '../../lib/shopping'
import { fakeServer, renderSignedIn } from '../../test/fake'
import { insurance } from '../../test/shopping'
import { ShopAroundCard } from './ShopAround'

function show(...costs: ShopCost[]) {
  const server = fakeServer({ get_shop_around: () => costs })
  return { server, ...renderSignedIn(<ShopAroundCard />) }
}

describe("Bills' Worth shopping around", () => {
  it('says how to go about it, then what each costs, how it moved and what a tenth off is', async () => {
    show(insurance(), insurance({ key: 'pine', name: 'Pine Internet', monthlyCents: 15_000 }))
    const card = await screen.findByRole('region', { name: 'Worth shopping around' })
    expect(card).toHaveTextContent('Compare the same cover or speed, then ask yours to match it.')
    const [dearer, cheaper] = within(card).getAllByRole('listitem')
    expect(dearer).toHaveTextContent('$3,600 a year, so 10% off is $360.')
    expect(within(dearer!).getByText('50% more than about a year ago')).toHaveClass('money-problem')
    expect(within(cheaper!).getByText('25% less than about a year ago')).toHaveClass('money-in')
  })

  it('is not there with nothing to shop for', async () => {
    const { server, container } = show()
    await waitFor(() => expect(server.actions('get_shop_around')).toHaveLength(1))
    expect(container).toBeEmptyDOMElement()
  })
})
