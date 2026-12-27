import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { forecastOf } from '../../../server/src/domain/horizon/forecast'
import { fakeServer, renderSignedIn } from '../test/fake'
import { forecastOn } from '../test/forecast'
import { exampleHorizon } from '../test/horizon'
import { SinceThen } from './SinceThen'

const HORIZON = exampleHorizon() // On Mar 10, 2026.
const { plan } = forecastOf(HORIZON)!

/** The cards' entry, when the plan had them done in this month on Feb 10. */
function show(cards: string | null) {
  const weeks = [forecastOn('2026-02-10', HORIZON, { plan: { ...plan, cards } })]
  const server = fakeServer({ get_forecast_history: () => weeks })
  renderSignedIn(<SinceThen horizon={HORIZON} id="cards" />)
  return server
}

describe('SinceThen', () => {
  it('says how many months sooner or later a goal is done than it was', async () => {
    expect(plan.cards).toBe('2026-09-01')
    show('2026-11-01')
    expect(await screen.findByText('2 months sooner than on Feb 10')).toHaveClass('hz-tone-save')
  })

  it('says when it slipped', async () => {
    show('2026-08-01')
    expect(await screen.findByText('1 month later than on Feb 10')).toHaveClass('hz-tone-owe')
  })

  it('says nothing when it has not moved, or had no date', async () => {
    for (const was of [plan.cards!, null]) {
      const server = show(was)
      await waitFor(() => expect(server.actions('get_forecast_history')).toHaveLength(1))
      expect(screen.queryByText(/than on/)).toBeNull()
    }
  })
})
