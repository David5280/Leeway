// Every dollar's job on Payday: the bills as one line, each step checked
// off once the banks show it done, essentials and fun money against their
// limits, the cash already in checking planned with the paycheck, a warning
// when the musts outrun the money to plan, and
// the switch for how cards are paid.

import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { Playbook } from '../../../api/client'
import { planServer, renderPlanning } from '../../../test/planning'
import { playbookOf, SPLIT } from '../../../test/playbook'

function show(playbook: Playbook, handlers: Parameters<typeof planServer>[0] = {}) {
  const server = planServer({ get_payday_playbook: () => playbook, ...handlers })
  renderPlanning('/plan')
  return { user: userEvent.setup(), server }
}

const card = () => screen.findByRole('region', { name: "Every dollar's job" })

/** The row whose name is the given label. */
const rowOf = (inside: HTMLElement, label: string) =>
  within(inside)
    .getByText(label, { selector: '.playbook-row-name' })
    .closest<HTMLElement>('.job-row')!

describe("Every dollar's job", () => {
  it('follows this paycheck, with how many steps are done', async () => {
    show(playbookOf({ split: SPLIT }))
    const split = await card()
    // Bills (one paid of two), the card and the emergency fund: only the fund is done.
    expect(split).toHaveTextContent('1 of 3 steps done')
    const names = screen.getAllByRole('region').map((one) => one.getAttribute('aria-label'))
    expect(names.indexOf("Every dollar's job")).toBe(names.indexOf('This paycheck') + 1)
  })

  it('says what the cards cost a month in interest, and how much the extra saves', async () => {
    show(playbookOf({ split: SPLIT }))
    const split = await card()
    const callout = split.querySelector<HTMLElement>('.split-interest')!
    expect(callout).toHaveTextContent(
      "Carrying these balances costs about $40 a month in interest. This paycheck's extra saves about $3 of it.",
    )
    // $3 of $40 is about 8%.
    expect(callout.querySelector<HTMLElement>('.split-fill')!.style.width).toBe('8%')
  })

  it('leaves the interest out when no card charges any', async () => {
    const lines = SPLIT.lines.map((line) => ({ ...line, interestCents: 0 }))
    show(playbookOf({ split: { ...SPLIT, lines } }))
    const split = await card()
    expect(split.querySelector('.split-interest')).toBeNull()
  })

  it('checks off what is done and says how far the rest has got', async () => {
    show(playbookOf({ split: SPLIT }))
    const split = await card()
    expect(rowOf(split, 'Emergency fund')).toHaveTextContent('Done')
    expect(rowOf(split, 'Bills this paycheck pays')).not.toHaveClass('is-done')
    expect(rowOf(split, 'Bills this paycheck pays')).toHaveTextContent('$60.00 of $1,260.00 so far')
    expect(rowOf(split, 'Acme Card')).toHaveTextContent('$50.00 of $200.00 so far')
    // How the amount breaks down is the math sheet's to say, so the row stays short.
    expect(rowOf(split, 'Acme Card')).toHaveTextContent('Why Acme Card. Due')
    expect(rowOf(split, 'Acme Card')).not.toHaveTextContent('minimum plus')
    expect(rowOf(split, 'Fun money')).toHaveTextContent('$40 left, about $4 a day until payday')
    expect(split.querySelectorAll('.split-mark-done')).toHaveLength(1)
    expect(split).toHaveTextContent('Suggestions only. You move the money yourself.')
  })

  it('shows the bills as one line, leaving each bill to Spending', async () => {
    show(playbookOf({ split: SPLIT }))
    const split = await card()
    const bills = rowOf(split, 'Bills this paycheck pays')
    expect(bills).toHaveTextContent('2 bills, each listed under Spending.')
    expect(bills).toHaveTextContent('$1,260')
    expect(within(split).queryByText('Rent')).toBeNull()
    expect(within(split).queryByText('Phone')).toBeNull()
  })

  it('checks the bills line off once every bill is paid', async () => {
    const lines = SPLIT.lines.map((line) =>
      line.kind === 'bill' ? { ...line, doneCents: line.amountCents, done: true } : line,
    )
    show(playbookOf({ split: { ...SPLIT, lines } }))
    const bills = rowOf(await card(), 'Bills this paycheck pays')
    expect(bills).toHaveClass('is-done')
    expect(bills).toHaveTextContent('Paid')
  })

  it('shows a card with nothing due this paycheck, without a progress line', async () => {
    show(playbookOf({ split: SPLIT }))
    const row = rowOf(await card(), 'Store Card')
    expect(row).toHaveTextContent('$0')
    expect(row.querySelector('.split-progress')).toBeNull()
  })

  it('shows spending past its limit in amber', async () => {
    const lines = SPLIT.lines.map((line) =>
      line.kind === 'fun' ? { ...line, doneCents: 16_000 } : line,
    )
    show(playbookOf({ split: { ...SPLIT, lines } }))
    const row = rowOf(await card(), 'Fun money')
    expect(within(row).getByText('$60 past it so far')).toHaveClass('is-over')
  })

  it('warns when bills, minimums and essentials outrun the paycheck', async () => {
    show(playbookOf({ split: { ...SPLIT, shortCents: 9_000 } }))
    expect(await card()).toHaveTextContent(
      'Bills, card minimums and essentials come to $90 more than you have to plan',
    )
  })

  it('plans the cash already in checking with the paycheck', async () => {
    show(playbookOf({ split: { ...SPLIT, carriedCents: 50_000 } }))
    expect(await card()).toHaveTextContent(
      '$2,100 paycheck plus $500 already in checking: $2,600 to plan',
    )
  })

  it('takes an overdraft off the paycheck', async () => {
    show(playbookOf({ split: { ...SPLIT, carriedCents: -5_000 } }))
    expect(await card()).toHaveTextContent(
      '$2,100 paycheck less $50 checking is overdrawn: $2,050 to plan',
    )
  })

  it('says nothing of checking when it held nothing to plan', async () => {
    show(playbookOf({ split: SPLIT }))
    expect(await card()).not.toHaveTextContent('to plan')
  })

  it('leaves out the step count when there is no step to take', async () => {
    const lines = SPLIT.lines.filter((line) => line.kind === 'essentials')
    show(playbookOf({ split: { ...SPLIT, lines } }))
    expect(await card()).not.toHaveTextContent('done')
  })

  it('opens the math from the paycheck to each job', async () => {
    const { user } = show(playbookOf({ split: SPLIT }))
    await user.click(within(await card()).getByRole('button', { name: /Every dollar's job/ }))
    const sheet = await screen.findByRole('dialog')
    expect(sheet).toHaveTextContent('Left without a job')
    expect(sheet).toHaveTextContent('Step by step')
  })

  it('is left out until there is a split', async () => {
    show(playbookOf())
    await screen.findByRole('region', { name: 'This paycheck' })
    expect(screen.queryByRole('region', { name: "Every dollar's job" })).toBeNull()
  })
})

describe('How to pay your cards', () => {
  const switchOf = async () =>
    within(await card()).getByRole('group', { name: 'How to pay your cards' })

  it('shows the card plan in use and what it does', async () => {
    show(playbookOf({ split: SPLIT }))
    const plans = await switchOf()
    expect(within(plans).getByRole('button', { name: 'Split with savings' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(await card()).toHaveTextContent('until the fund is full')
  })

  it('saves another card plan and says what it does', async () => {
    const { user, server } = show(playbookOf({ split: SPLIT }), {
      update_settings: () => ({}),
    })
    await user.click(within(await switchOf()).getByRole('button', { name: 'Minimum payments' }))
    await waitFor(() =>
      expect(server.actions('update_settings')).toEqual([
        { savingsPlan: { cardPlan: 'minimums' } },
      ]),
    )
  })

  it("says so when the plan doesn't save", async () => {
    const { user } = show(playbookOf({ split: SPLIT }), {
      update_settings: () => Promise.reject(new Error('down')),
    })
    await user.click(
      within(await switchOf()).getByRole('button', { name: 'Pay statements in full' }),
    )
    expect(await within(await card()).findByRole('alert')).toBeVisible()
  })
})
