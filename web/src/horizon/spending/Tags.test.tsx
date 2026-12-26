import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { fakeServer, renderSignedIn } from '../../test/fake'
import { Tags } from './Tags'

const total = (tag: string, spentCents: number) => ({
  tag,
  spentCents,
  receivedCents: 0,
  count: 2,
  firstDate: '2026-08-01',
  lastDate: '2026-08-20',
})

function openTags(totals: ReturnType<typeof total>[]) {
  const server = fakeServer({ get_tag_totals: () => totals })
  renderSignedIn(<Tags start="2026-08-01" end="2026-08-31" />)
  return server
}

describe('what the owner’s tags came to', () => {
  it('sets them on one scale, each opening its purchases', async () => {
    const server = openTags([total('wedding', 80_000), total('road trip', 20_000)])
    const tags = await screen.findByRole('region', { name: 'By your tags' })
    const [wedding, trip] = within(tags).getAllByRole('link')
    expect(wedding).toHaveTextContent('wedding$800')
    expect(trip!.querySelector('.hz-bar')).toHaveStyle({ width: '25%' })
    expect(trip).toHaveAttribute('href', '/spending/activity?tag=road+trip&range=all')
    expect(server.actions('get_tag_totals')).toEqual([{ start: '2026-08-01', end: '2026-08-31' }])
  })

  it('shows nothing when the days have none, or only money back', async () => {
    const server = openTags([total('returned', 0)])
    await waitFor(() => expect(server.actions('get_tag_totals')).toHaveLength(1))
    expect(screen.queryByRole('region')).toBeNull()
  })
})
