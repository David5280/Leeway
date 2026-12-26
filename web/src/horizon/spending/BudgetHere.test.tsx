import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { Category } from '../../api/client'
import { category, failing, fakeServer, renderSignedIn } from '../../test/fake'
import { BudgetHere } from './BudgetHere'

async function openBudget(
  fields: Partial<Category>,
  triedCents: number | null = null,
  overrides = {},
) {
  let food = category('Groceries', { id: 'food', ...fields })
  const server = fakeServer(
    {
      list_categories: () => [food],
      update_category: ({ id: _id, ...change }) => (food = { ...food, ...change }),
    },
    overrides,
  )
  renderSignedIn(<BudgetHere categoryId="food" triedCents={triedCents} />)
  await screen.findByText(/Budget:/)
  return server
}

const line = () => document.querySelector('.hz-budget-here')!
const make = () => screen.queryByRole('button', { name: /^Make it/ })

describe('a category’s budget where its spending is seen', () => {
  it('can be typed over', async () => {
    const server = await openBudget({ budgetCents: 40_000 })
    expect(line()).toHaveTextContent('Budget: $400 a month')
    expect(make()).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Change Groceries budget' }))
    const box = screen.getByRole('textbox', { name: 'Groceries budget amount' })
    await userEvent.clear(box)
    await userEvent.type(box, '350{Enter}')
    expect(server.actions('update_category')).toEqual([{ id: 'food', budgetCents: 35_000 }])
  })

  it('takes what the slider tries, to the whole dollar, and then has nothing left to offer', async () => {
    const server = await openBudget({ budgetCents: null }, 31_260)
    expect(line()).toHaveTextContent('Budget: Set budget')
    await userEvent.click(make()!)
    expect(server.actions('update_category')).toEqual([{ id: 'food', budgetCents: 31_300 }])
    await waitFor(() => expect(make()).toBeNull())
    expect(line()).toHaveTextContent('$313 a month')
  })

  it('keeps a weekly budget weekly', async () => {
    const server = await openBudget({ budgetCents: 9_000, budgetCadence: 'week' }, 26_000)
    expect(make()).toHaveTextContent('Make it $60 a week')
    await userEvent.click(make()!)
    expect(server.actions('update_category')).toEqual([{ id: 'food', budgetCents: 6_000 }])
  })

  it('says why when it cannot be kept', async () => {
    await openBudget({ budgetCents: 40_000 }, 30_000, {
      '/api/actions/update_category': failing('Not now.'),
    })
    await userEvent.click(make()!)
    expect(await screen.findByText('Not now.')).toBeVisible()
  })

  it('shows nothing for a category since deleted', async () => {
    const server = fakeServer({ list_categories: () => [] })
    renderSignedIn(<BudgetHere categoryId="food" triedCents={null} />)
    await waitFor(() => expect(server.actions('list_categories')).toHaveLength(1))
    expect(document.querySelector('.hz-budget-here')).toBeNull()
  })
})
