// The debt free date on Paying off your debts (DebtFreeBy.tsx): a month is
// previewed before it is used, saving it changes the plan, and it can be
// removed. The words are tested in debtFreeText.test.ts.

import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paths } from '../../../routes'
import { settingsHandlers, settingsWith } from '../../../test/fake'
import { moneyPlan } from '../../../test/moneyPlan'
import { planServer, renderPlanning } from '../../../test/planning'
import type { Settings } from '../../../api/client'

beforeEach(() => {
  // Pinned, so the months offered start the same whenever this runs.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-17T18:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** How the plan stands for a date: on track, taking $350 a paycheck from fun money. */
const goalFor = (by: string | null) => (by ? { by, onTrack: true, fromFunCents: 35_000 } : null)

/** The page with the money plan answering for the date asked about, or else the one saved. */
function show(saved: string | null = null) {
  const initial = settingsWith({ savingsPlan: { debtFreeBy: saved } }) as Settings
  const handlers = settingsHandlers(initial)
  const server = planServer({
    ...handlers,
    get_money_plan: (input: { debtFreeBy?: string | null }) => {
      const stored = (handlers.get_settings!({}) as Settings).savingsPlan.debtFreeBy
      const by = input.debtFreeBy === undefined ? stored : input.debtFreeBy
      return moneyPlan({ debtFreeGoal: goalFor(by) })
    },
  })
  renderPlanning(paths.cardPayoff(), initial)
  return { server, user: userEvent.setup() }
}

const picker = () => screen.findByRole('combobox', { name: /Pick a month/ })

describe('Debt free by', () => {
  it('offers the months ahead with no date set, and nothing to save yet', async () => {
    show()
    const select = await picker()
    expect(select).toHaveValue('')
    expect(screen.getByRole('option', { name: 'Dec 2026' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Use this date' })).toBeNull()
  })

  it('previews a month, then saves it', async () => {
    const { server, user } = show()
    await user.selectOptions(await picker(), '2027-06-01')
    expect(
      await screen.findByText('On track for Jun 2027, with $350 a paycheck less fun money.'),
    ).toBeInTheDocument()
    expect(server.actions('get_money_plan')).toContainEqual({ debtFreeBy: '2027-06-01' })
    expect(server.actions('update_settings')).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Use this date' }))
    await waitFor(() =>
      expect(server.actions('update_settings')).toEqual([
        { savingsPlan: { debtFreeBy: '2027-06-01' } },
      ]),
    )
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Use this date' })).toBeNull())
  })

  it('shows how a saved date stands, and removes it', async () => {
    const { server, user } = show('2027-06-01')
    expect(await picker()).toHaveValue('2027-06-01')
    expect(
      await screen.findByText('On track for Jun 2027, with $350 a paycheck less fun money.'),
    ).toBeInTheDocument()
    await user.selectOptions(await picker(), '')
    await user.click(screen.getByRole('button', { name: 'Remove the date' }))
    await waitFor(() =>
      expect(server.actions('update_settings')).toEqual([{ savingsPlan: { debtFreeBy: null } }]),
    )
  })
})
