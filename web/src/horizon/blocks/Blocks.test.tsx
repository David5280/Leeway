import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { DEFAULT_HOME_BLOCKS, type HomeBlock } from '../../../../server/src/domain/homeBlocks'
import {
  failing,
  fakeServer,
  renderSignedIn,
  settingsHandlers,
  settingsWith,
} from '../../test/fake'
import { exampleHorizon } from '../../test/horizon'
import { HorizonPage } from '../HorizonPage'

/** Three blocks, for what doesn't rest on which Home opens with. */
const THREE: HomeBlock[] = ['next_dollar', 'goals', 'unusual']

async function openHome(homeBlocks: HomeBlock[] = THREE, overrides = {}) {
  const settings = settingsWith({ homeBlocks })
  const server = fakeServer(
    {
      get_horizon: () => exampleHorizon(),
      get_best_moves: () => [],
      get_unusual_spending: () => ({ holidays: null, oneOffs: [] }),
      get_monthly_totals: () => ({ firstTransactionDate: null, months: [], usual: null }),
      list_accounts: () => [],
      list_alerts: () => [],
      list_transactions: () => ({ transactions: [], total: 0 }),
      get_summary: () => ({ headline: 'All is well.', points: [], ai: 'off' }),
      ...settingsHandlers(settings),
    },
    overrides,
  )
  renderSignedIn(<HorizonPage />, { settings })
  await screen.findByRole('heading', { level: 1 })
  return server
}

const arrange = () => userEvent.click(screen.getByRole('button', { name: 'Arrange these' }))
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const bars = () => [...document.querySelectorAll<HTMLElement>('.hz-slot-bar')]
const names = () => bars().map((bar) => bar.textContent)
const saved = (server: Awaited<ReturnType<typeof openHome>>) => server.actions('update_settings')

const [BEST, NEXT, LIST, HOLIDAYS] = [
  'Money you could keep',
  'What your next $100 does',
  'Your list, in your order',
  'Holidays and one-offs',
]

describe('the blocks under the picture', () => {
  it('shows those kept, in their order, and nothing to arrange them with until asked', async () => {
    await openHome(['goals', 'next_dollar'])
    const headings = within(document.querySelector('.hz-low')!).getAllByRole('heading')
    expect(headings.map((one) => one.textContent)).toEqual([LIST, expect.stringMatching(/\$100/)])
    expect(bars()).toEqual([])
  })

  it('names each while arranging, even one with nothing to show today', async () => {
    await openHome()
    await arrange()
    expect(names()).toEqual([NEXT, LIST, HOLIDAYS])
    await press('Done')
    expect(bars()).toEqual([])
  })

  it('moves one with its buttons, and keeps it at once', async () => {
    const server = await openHome()
    await arrange()
    expect(screen.getByRole('button', { name: `Move ${NEXT} earlier` })).toBeDisabled()
    expect(screen.getByRole('button', { name: `Move ${HOLIDAYS} later` })).toBeDisabled()
    await press(`Move ${NEXT} later`)
    expect(names()).toEqual([LIST, NEXT, HOLIDAYS])
    await press(`Move ${HOLIDAYS} earlier`)
    expect(saved(server)).toEqual([
      { homeBlocks: ['goals', 'next_dollar', 'unusual'] },
      { homeBlocks: ['goals', 'unusual', 'next_dollar'] },
    ])
  })

  it('takes one off, adds another, and puts them back as they were', async () => {
    const server = await openHome(DEFAULT_HOME_BLOCKS)
    await arrange()
    expect(screen.queryByRole('button', { name: 'Put back as they were' })).toBeNull()
    await press(`Take ${HOLIDAYS} off Home`)
    await press('Your latest purchases')
    await press('In a few words')
    expect(names()).toEqual([BEST, NEXT, LIST, 'Your latest purchases', 'In a few words'])
    expect(await screen.findByText('All is well.')).toBeVisible()
    await press('Put back as they were')
    expect(names()).toEqual([BEST, NEXT, LIST, HOLIDAYS])
    expect(saved(server).at(-1)).toEqual({ homeBlocks: DEFAULT_HOME_BLOCKS })
  })

  it('offers what the other pages show, too', async () => {
    const server = await openHome([])
    await arrange()
    await press('What each month left you')
    await press('What it’s made of')
    await waitFor(() => expect(server.actions('get_monthly_totals')).not.toEqual([]))
    expect(saved(server).at(-1)).toEqual({ homeBlocks: ['months', 'made_of'] })
  })

  it('drags one over another, and keeps it only once let go', async () => {
    const server = await openHome()
    await arrange()
    const [first] = bars()
    fireEvent.dragStart(first!)
    fireEvent.dragOver(bars()[2]!)
    expect(names()).toEqual([LIST, HOLIDAYS, NEXT])
    // Over itself nothing changes.
    fireEvent.dragOver(bars()[2]!)
    expect(saved(server)).toEqual([])
    fireEvent.dragEnd(bars()[2]!)
    await waitFor(() =>
      expect(saved(server)).toEqual([{ homeBlocks: ['goals', 'unusual', 'next_dollar'] }]),
    )
  })

  it('keeps nothing when one is let go where it was, or something else is dragged by', async () => {
    const server = await openHome()
    const slot = () => document.querySelectorAll('.hz-slot')[1]!
    fireEvent.dragOver(slot())
    await arrange()
    fireEvent.dragOver(slot())
    fireEvent.dragStart(bars()[0]!)
    fireEvent.dragEnd(bars()[0]!)
    expect(names()).toEqual([NEXT, LIST, HOLIDAYS])
    expect(saved(server)).toEqual([])
  })

  it('puts the order back, and says why, when it cannot be kept', async () => {
    await openHome(undefined, { '/api/actions/update_settings': failing('Not now.') })
    await arrange()
    await press(`Move ${NEXT} later`)
    expect(await screen.findByText('Not now.')).toBeVisible()
    await waitFor(() => expect(names()).toEqual([NEXT, LIST, HOLIDAYS]))
  })
})
