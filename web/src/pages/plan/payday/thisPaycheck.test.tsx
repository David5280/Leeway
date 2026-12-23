// This paycheck on Payday once there is pay and a split: what can be spent
// until payday, a line for the moment of the pay period, the paycheck as one
// bar filled as far as each job is done, and the footer. The plain form,
// before there is a split, is in playbook.test.tsx.

import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Playbook } from '../../../api/client'
import { planServer, renderPlanning } from '../../../test/planning'
import { LAST_PAYDAY, planOf, playbookOf, SPLIT, SPLIT_JOBS } from '../../../test/playbook'

function show(playbook: Playbook) {
  planServer({ get_payday_playbook: () => playbook })
  renderPlanning('/plan')
}

const card = () => screen.findByRole('region', { name: 'This paycheck' })

/** The key's items, as the owner reads them. */
const keyItems = (inside: HTMLElement) =>
  within(within(inside).getByRole('list', { name: 'Where this paycheck goes' }))
    .getAllByRole('listitem')
    .map((item) => item.textContent)

describe('This paycheck', () => {
  it('mid period leads with what is left to spend, a day at a time, and the pace', async () => {
    show(playbookOf({ split: SPLIT }))
    const paycheck = await card()
    expect(paycheck).toHaveTextContent('Left to spend$450')
    // $310 spent with 5 of 14 days gone, where $179 would be on pace.
    expect(paycheck).toHaveTextContent(
      "$45 a day for 10 days. That's $131 more than planned by now.",
    )
    // The paycheck's math moves into its drill-down.
    expect(paycheck).not.toHaveTextContent('Left for everyday spending')
  })

  it('draws the paycheck as one bar, each job with what is done of it', async () => {
    show(playbookOf({ split: SPLIT }))
    const paycheck = await card()
    expect(keyItems(paycheck)).toEqual([
      'Bills $1,260.00$60.00 paid',
      'Cards $200.00$50.00 paid',
      'Saving $140saved',
      'Spending $500$310 spent',
    ])
    const fills = [...paycheck.querySelectorAll<HTMLElement>('.pay-fill')]
    expect(fills.map((fill) => fill.style.width)).toEqual(['5%', '25%', '100%', '62%'])
  })

  it('turns spending amber once it runs past what was planned', async () => {
    const jobs = SPLIT_JOBS.map((job) =>
      job.kind === 'spending' ? { ...job, doneCents: 60_000 } : job,
    )
    show(playbookOf({ split: SPLIT, jobs }))
    const paycheck = await card()
    const segments = [...paycheck.querySelectorAll('.pay-seg')].map((seg) => seg.className)
    expect(segments).toEqual([
      'pay-seg job-bills',
      'pay-seg job-debt',
      'pay-seg job-saving',
      'pay-seg job-over',
    ])
    // Its key wears the same amber.
    expect(paycheck.querySelectorAll('.split-dot.job-over')).toHaveLength(1)
  })

  it('ends on the next paycheck and how the last pay period ended', async () => {
    show(playbookOf({ split: SPLIT }))
    expect(await card()).toHaveTextContent(
      'Next paycheck Fri, Nov 27 · Last pay period: left over $44',
    )
  })

  it('on payday asks for the money to be moved first, and leaves the close-out to its own card', async () => {
    show(playbookOf({ split: SPLIT, justPaid: true, today: LAST_PAYDAY }))
    const paycheck = await card()
    expect(paycheck).toHaveTextContent('Yours to spend until payday$450')
    // Rent, the rest of the card and nothing for the saved fund: $1,350.
    expect(paycheck).toHaveTextContent(
      "Payday! Send $1,350 to bills, cards and saving first. Then it's $45 a day for 14 days.",
    )
    expect(paycheck).toHaveTextContent('Next paycheck Fri, Nov 27')
    expect(paycheck).not.toHaveTextContent('Last pay period')
  })

  it('in the last days counts down to payday', async () => {
    show(playbookOf({ split: SPLIT, today: '2026-11-25' }))
    expect(await card()).toHaveTextContent('2 days to payday, $45 a day.')
  })

  it('the day before payday says what is left becomes the leftover', async () => {
    show(playbookOf({ split: SPLIT, today: '2026-11-26' }))
    const paycheck = await card()
    expect(paycheck).toHaveTextContent('Left until payday$450')
    expect(paycheck).toHaveTextContent(
      "Payday is Fri, Nov 27. What's left becomes your leftover, with ideas for it.",
    )
  })

  it('says how far past the plan spending went, never "left", whatever the day', async () => {
    const plan = { ...playbookOf({ split: SPLIT }).plan, safeToSpendCents: -12_300 }
    show(playbookOf({ split: SPLIT, plan, today: '2026-11-25' }))
    const paycheck = await card()
    expect(paycheck).toHaveTextContent('Past your paycheck plan$123')
    expect(paycheck).toHaveTextContent('2 days until payday, Fri, Nov 27.')
    expect(paycheck).not.toHaveTextContent('a day.')
  })

  it('keeps its plain form while pay is unknown, even with a split', async () => {
    show(playbookOf({ split: SPLIT, plan: planOf(undefined, null) }))
    const paycheck = await card()
    expect(paycheck).toHaveTextContent('Safe to spend now$450')
    expect(paycheck.querySelector('.pay-bar')).toBeNull()
  })
})
