import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { AvoidableFee } from '../../../../server/src/domain/avoidableFees'
import { fakeServer, renderSignedIn } from '../../test/fake'
import { AvoidableFees } from './AvoidableFees'

const MONTHLY: AvoidableFee = {
  ...{ kind: 'monthly', accountId: 'spare', accountName: 'Spare Checking' },
  ...{ totalCents: 18_000, count: 12, lastOn: '2026-11-02', still: true },
}
const LATE: AvoidableFee = {
  ...{ kind: 'late', accountId: 'card', accountName: 'Acme Card' },
  ...{ totalCents: 4_500, count: 1, lastOn: '2026-05-20', still: false },
}

function show(fees: AvoidableFee[]) {
  const totalCents = fees.reduce((sum, fee) => sum + fee.totalCents, 0)
  const server = fakeServer({
    get_avoidable_fees: () => ({ since: '2025-11-17', totalCents, fees }),
  })
  renderSignedIn(<AvoidableFees />)
  return server
}

describe('AvoidableFees', () => {
  it('says how to stop the ones that still come, and gives credit for the ones that have', async () => {
    show([MONTHLY, LATE])
    const part = within(await screen.findByRole('region', { name: '$225 in fees you can skip' }))
    expect(part.getAllByRole('listitem').map((row) => row.textContent)).toEqual([
      'Monthly charge$18012 times on Spare Checking. Close the account, or ask the bank what waives it.',
      'Late fees$45Once on Acme Card, none since May 20.',
    ])
    const [monthly, late] = document.querySelectorAll('.hz-bar')
    expect(monthly).toHaveClass('hz-owe')
    expect(monthly).toHaveStyle({ width: '100%' })
    expect(late).toHaveClass('hz-bills')
    expect(late).toHaveStyle({ width: '25%' })
  })

  it('shows nothing in a year with none', async () => {
    const server = show([])
    await expect.poll(() => server.actions('get_avoidable_fees')).toHaveLength(1)
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
  })
})
