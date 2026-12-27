import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { fakeServer, renderSignedIn, settingsHandlers, settingsWith } from '../../test/fake'
import { usualLeaving } from '../../test/horizon'
import { MovedAway } from './MovedAway'
import type { UsualMonthData } from './monthSteps'

const NOV_30 = '2026-11-30'

function show(sentAwayLast: UsualMonthData['sentAwayLast'], sentAwayCents = 0) {
  const settings = settingsWith({})
  const server = fakeServer(settingsHandlers(settings))
  const month = usualLeaving(70_000, { sentAwayCents, sentAwayLast })
  const { container } = renderSignedIn(<MovedAway month={month} />, { settings })
  return { server, container }
}

describe('MovedAway', () => {
  it('says what would be left without it, and one press says it has stopped', async () => {
    const { server, container } = show({ on: NOV_30, stopped: null }, 27_000)
    expect(container).toHaveTextContent(
      'Money last moved to an account outside Leeway on Nov 30. If you’ve stopped, a usual month leaves $970.',
    )
    await userEvent.click(screen.getByRole('button', { name: 'I’ve stopped' }))
    expect(server.actions('update_settings')).toEqual([{ transfersStoppedOn: NOV_30 }])
  })

  it('lets them take their word back', async () => {
    const { server, container } = show({ on: NOV_30, stopped: 'said' })
    expect(container).toHaveTextContent('since Nov 30, so none is counted')
    await userEvent.click(screen.getByRole('button', { name: 'Count it again' }))
    expect(server.actions('update_settings')).toEqual([{ transfersStoppedOn: null }])
  })

  it('asks nothing once it went quiet by itself', () => {
    const { container } = show({ on: NOV_30, stopped: 'quiet' })
    expect(container).toHaveTextContent('since Nov 30, so none is counted')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('says nothing when none ever moved', () => {
    show(null)
    expect(screen.queryByText(/outside Leeway/)).toBeNull()
  })
})
