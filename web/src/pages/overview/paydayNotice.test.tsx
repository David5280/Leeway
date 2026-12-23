// The payday notice on the dashboard: a card for the last days before payday
// and the few days after it that opens Payday, and nothing otherwise.

import { screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Playbook } from '../../api/client'
import { failing, fakeServer, renderSignedIn } from '../../test/fake'
import { LAST_PAYDAY, OVER_BUDGET, playbookOf, SPLIT } from '../../test/playbook'
import { landsOn, PaydayNotice, paydayTitle } from './PaydayNotice'

afterEach(() => vi.unstubAllGlobals())

function show(playbook: Playbook) {
  fakeServer({ get_payday_playbook: () => playbook })
  return renderSignedIn(<PaydayNotice />)
}

/** Lets the playbook's read settle before checking that nothing was drawn. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

describe('PaydayNotice', () => {
  it('greets a new paycheck with what was left and opens Payday', async () => {
    show(playbookOf({ justPaid: true, today: LAST_PAYDAY }))
    const card = await screen.findByRole('region', { name: 'Payday' })
    expect(card).toHaveTextContent(
      "It's paydayYou had $44 left from your last paycheck. See what this one covers.",
    )
    expect(screen.getByText('$44')).toHaveClass('money-in')
    expect(screen.getByRole('link')).toHaveAttribute('href', '/plan')
  })

  it("points to the new paycheck's plan just below, without drawing it a second time", async () => {
    show(playbookOf({ justPaid: true, today: LAST_PAYDAY, split: SPLIT }))
    const card = await screen.findByRole('region', { name: 'Payday' })
    expect(card).toHaveTextContent('Your plan for this one is just below.')
    expect(card.querySelectorAll('.share-part')).toHaveLength(0)
  })

  it('leaves out the leftover when spending ran over', async () => {
    show(playbookOf({ budgets: OVER_BUDGET, justPaid: true, today: '2026-11-15' }))
    expect(await screen.findByRole('region', { name: 'Payday' })).toHaveTextContent(
      'Payday was FridaySee what this one covers.',
    )
  })

  it('says payday is today only on the day, and when it was after that', () => {
    // The last payday is Friday, Nov 13.
    const title = (today: string) => paydayTitle({ lastPayday: LAST_PAYDAY, today }, 'en-US')
    expect(title('2026-11-13')).toBe("It's payday")
    expect(title('2026-11-14')).toBe('Payday was yesterday')
    expect(title('2026-11-15')).toBe('Payday was Friday')
  })

  it('shows where the next paycheck will go the day before it lands', async () => {
    const ahead = {
      payday: '2026-11-27',
      paycheckCents: 210_000,
      carriedCents: 0,
      jobs: [
        { kind: 'bills', cents: 105_000, doneCents: 0 },
        { kind: 'debt', cents: 63_000, doneCents: 0 },
        { kind: 'spending', cents: 42_000, doneCents: 0 },
      ],
    } as const
    show(playbookOf({ today: '2026-11-26', ahead: { ...ahead, jobs: [...ahead.jobs] } }))
    const card = await screen.findByRole('region', { name: 'Payday' })
    expect(card).toHaveTextContent(
      'Payday tomorrowYour $2,100 paycheck lands tomorrow. Here is where it will go.',
    )
    expect(screen.getByText('$2,100')).toHaveClass('money-in')
    expect(card).toHaveTextContent('Bills50%$1,050')
    expect(card).toHaveTextContent('Cards and loans30%$630')
    expect(card).toHaveTextContent('To spend20%$420')
    expect(card.querySelectorAll('.share-part')).toHaveLength(3)
    expect(screen.getByRole('link')).toHaveAttribute('href', '/plan')
  })

  it.each([
    [90_000, 'With $900 already in checking, here is where it will go.'],
    [-5_000, 'With checking $50 overdrawn, here is where it will go.'],
  ])('says what checking adds or takes when it holds %s cents', async (carriedCents, words) => {
    const ahead = { payday: '2026-11-27', paycheckCents: 210_000, carriedCents, jobs: [] }
    show(playbookOf({ today: '2026-11-26', ahead }))
    expect(await screen.findByRole('region', { name: 'Payday' })).toHaveTextContent(words)
  })

  it('names the weekday two days out, and draws no strip for a plan with no jobs', async () => {
    const ahead = { payday: '2026-11-27', paycheckCents: 210_000, carriedCents: 0, jobs: [] }
    show(playbookOf({ today: '2026-11-25', ahead }))
    const card = await screen.findByRole('region', { name: 'Payday' })
    expect(card).toHaveTextContent('Payday FridayYour $2,100 paycheck lands Friday.')
    expect(card.querySelector('.share-part')).toBeNull()
  })

  it('greets the paycheck that landed over the one ahead', async () => {
    const ahead = { payday: '2026-11-27', paycheckCents: 210_000, carriedCents: 0, jobs: [] }
    show(playbookOf({ justPaid: true, today: LAST_PAYDAY, ahead }))
    const card = await screen.findByRole('region', { name: 'Payday' })
    expect(card).toHaveTextContent("It's payday")
  })

  it('says when the next paycheck lands in a word', () => {
    expect(landsOn('2026-11-26', '2026-11-27', 'en-US')).toBe('tomorrow')
    expect(landsOn('2026-11-25', '2026-11-27', 'en-US')).toBe('Friday')
  })

  it('shows nothing once the few days after payday have passed', async () => {
    const { container } = show(playbookOf({ justPaid: false }))
    await settle()
    expect(container).toBeEmptyDOMElement()
  })

  it('shows nothing when the playbook cannot be read', async () => {
    fakeServer({}, { '/api/actions/get_payday_playbook': failing('Nope', 500) })
    const { container } = renderSignedIn(<PaydayNotice />)
    await settle()
    expect(container).toBeEmptyDOMElement()
  })
})
