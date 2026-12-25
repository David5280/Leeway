// Why this much to each card (CardShares.tsx) on Your plan: the count down to
// what the cards get, then each card with what it covers and why.

import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { CLEARED, LATE, PAID, PART } from '../../../test/cardShares'
import { planServer, renderPlanning } from '../../../test/planning'
import { playbookOf, SPLIT } from '../../../test/playbook'
import type { CardShare } from './cardSharesText'
import type { TrackedSplit } from './splitText'

const EACH = 'Why this much to each card'

function show(cards: CardShare[], split: Partial<TrackedSplit> = {}) {
  const playbook = playbookOf({ split: { ...SPLIT, ...split } })
  planServer({ get_payday_playbook: () => ({ ...playbook, cards }) })
  renderPlanning()
}

const card = (name = EACH) => screen.findByRole('region', { name })

/** Each card's row, in order. */
const rows = (inside: HTMLElement) =>
  within(within(inside).getByRole('list', { name: 'Each card, in order' })).getAllByRole('listitem')

/** Cents that take SPLIT's round amounts off the dollar: 40 more paid, and 40 less for a bill. */
const CENTS: Record<string, number> = { Phone: -40, 'Acme Card': 80 }
const withCents = () =>
  SPLIT.lines.map((line) => ({
    ...line,
    amountCents: line.amountCents + (CENTS[line.label] ?? 0),
  }))

describe('CardShares', () => {
  it('counts the paycheck down to what the cards get, to the cent so it adds up', async () => {
    // Rounded to whole dollars, $2,100.40 less these would look a dollar off.
    show([CLEARED, PART], { paycheckCents: 210_040, lines: withCents() })
    const list = within(await card()).getByRole('list', { name: 'What comes before the cards' })
    const steps = within(list).getAllByRole('listitem')
    expect(steps.map((step) => step.textContent)).toEqual([
      'Paycheck$2,100.40',
      'Bills−$1,259.60',
      'Essentials−$400.00',
      'Fun money−$100.00',
      'Saving−$140.00',
      'Left for cards$200.80',
    ])
  })

  it('shows each card with its amount, what that covers, and why', async () => {
    show([CLEARED, PART])
    const [cleared, part] = rows(await card())
    expect(cleared).toHaveTextContent('Store Card$50.00')
    expect(cleared).toHaveTextContent('All of the $50.00 statement it had when this was planned.')
    expect(part).toHaveTextContent('Acme Card$150.00')
    expect(part).toHaveTextContent(PART.reason)
    expect(part).toHaveTextContent('so $450.00 stays on it.')
    expect(part).toHaveTextContent('24.99% rate · Saves about $3 a month in interest.')
  })

  it("says why one card comes before another, in the plan's own order", async () => {
    show([CLEARED, PART], { cardPlan: 'statement' })
    expect(await card()).toHaveTextContent('Statements you can pay off whole go first')
  })

  it('keeps a card that gets nothing, with why and no bar', async () => {
    show([PART, PAID])
    const paid = rows(await card())[1]!
    expect(paid).toHaveTextContent('Paid Card$0.00')
    expect(paid).toHaveTextContent('Its last statement is paid.')
    expect(paid.querySelector('.share-bar')).toBeNull()
  })

  it('shows a statement that came after the plan, and that the next plan counts it', async () => {
    show([PART, LATE])
    const late = rows(await card())[1]!
    expect(late).toHaveTextContent(LATE.reason)
    expect(late).toHaveTextContent('Its statement is $800.00, due Wed, Oct 28')
  })

  it('speaks of one card alone, with no order to explain', async () => {
    show([PART])
    const one = await card('Why this much to your card')
    expect(one).toHaveTextContent('To your card this paycheck')
    expect(one).not.toHaveTextContent('goes to your highest rate first')
  })

  it('says how far short the money falls in place of a count down that cannot add up', async () => {
    show([PART, PAID], { shortCents: 5_000 })
    const short = await card()
    expect(short).toHaveTextContent('come to $50 more than you have to plan')
    expect(within(short).queryByRole('list', { name: 'What comes before the cards' })).toBeNull()
  })

  it('is left out when no card is owed', async () => {
    show([])
    await screen.findByRole('region', { name: "Every dollar's job" })
    expect(screen.queryByRole('region', { name: /^Why this much/ })).toBeNull()
  })

  it('opens the math', async () => {
    show([CLEARED, PART])
    await userEvent.click(within(await card()).getByRole('button', { name: /Why this much/ }))
    expect(await screen.findByRole('dialog')).toHaveTextContent('For cards')
  })
})
