// When the owner's usual spending would clear their cards, under the plan's date.

import { waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Horizon } from '../../../horizon/outcome'
import { fakeServer, renderSignedIn } from '../../../test/fake'
import { pacedHorizon } from '../../../test/horizon'
import { UsualDebtDate } from './UsualDebtDate'

afterEach(() => vi.unstubAllGlobals())

/** What it says once the reads settle. */
async function said(horizon: Horizon): Promise<string | null> {
  const server = fakeServer({ get_horizon: () => horizon })
  const { container } = renderSignedIn(<UsualDebtDate />)
  await waitFor(() => expect(server.actions('get_horizon')).toHaveLength(1))
  await new Promise((resolve) => setTimeout(resolve, 20))
  return container.textContent
}

describe('UsualDebtDate', () => {
  it('gives the later date and what it costs', async () => {
    expect(await said(pacedHorizon(60_000))).toMatch(
      /^That counts on your budgets\. The way you usually spend, it is \w+ 2027, for \$\d+ more interest\. $/,
    )
  })

  it('says how far a little spending moves it either way', async () => {
    expect(await said(pacedHorizon(25_000))).toMatch(
      /more interest\. Spending \$100 a month less makes it \w+ \d{4}, and \$100 more means it is \w+ \d{4}\. $/,
    )
  })

  it('gives only the later side when the minimums alone set the date', async () => {
    expect(await said(pacedHorizon(1_000))).toMatch(
      /more interest\. Spending \$100 a month more means it is never paid off\. $/,
    )
  })

  it('says so when a usual month leaves nothing', async () => {
    expect(await said(pacedHorizon(-5_000))).toBe(
      'That counts on your budgets. The way you usually spend, a month leaves nothing for your cards.',
    )
  })

  it('says nothing when it is no later, no debt is owed or no usual month is known', async () => {
    expect(await said(pacedHorizon(200_000))).toBe('')
    expect(await said(pacedHorizon(60_000, []))).toBe('')
    expect(await said(pacedHorizon(null))).toBe('')
  })
})
