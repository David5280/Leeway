// Every dollar's job on Payday: the paycheck as one bar split by job, each
// step checked off once the banks show it done, everyday spending against its
// limit, and a warning when the musts outrun the paycheck.

import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { Playbook } from '../../../api/client'
import { planServer, renderPlanning } from '../../../test/planning'
import { playbookOf, SPLIT } from '../../../test/playbook'

function show(playbook: Playbook) {
  planServer({ get_payday_playbook: () => playbook })
  renderPlanning('/payday')
  return userEvent.setup()
}

const card = () => screen.findByRole('region', { name: "Every dollar's job" })

/** The row whose name is the given label. */
const rowOf = (inside: HTMLElement, label: string) =>
  within(inside)
    .getByText(label, { selector: '.playbook-row-name' })
    .closest<HTMLElement>('.split-row')!

describe("Every dollar's job", () => {
  it('follows this paycheck, with how many steps are done', async () => {
    show(playbookOf({ split: SPLIT }))
    const split = await card()
    expect(split).toHaveTextContent('2 of 4 done')
    const names = screen.getAllByRole('region').map((one) => one.getAttribute('aria-label'))
    expect(names.indexOf("Every dollar's job")).toBe(names.indexOf('This paycheck') + 1)
  })

  it('names each job in the key with its share of the paycheck', async () => {
    show(playbookOf({ split: SPLIT }))
    const split = await card()
    for (const words of [
      'Bills $1,260',
      'Cards and loans $200',
      'Usual spending $500',
      'Saving $140',
    ]) {
      expect(split).toHaveTextContent(words)
    }
  })

  it('checks off what is done and says how far the rest has got', async () => {
    show(playbookOf({ split: SPLIT }))
    const split = await card()
    expect(rowOf(split, 'Phone')).toHaveClass('is-done')
    expect(rowOf(split, 'Phone')).toHaveTextContent('Paid')
    expect(rowOf(split, 'Emergency fund')).toHaveTextContent('Done')
    expect(rowOf(split, 'Rent')).not.toHaveClass('is-done')
    expect(rowOf(split, 'Rent')).toHaveTextContent('Not yet')
    expect(rowOf(split, 'Acme Card')).toHaveTextContent('$50 of $200 so far')
    expect(rowOf(split, 'Your usual spending')).toHaveTextContent('$310 spent so far')
    expect(split.querySelectorAll('.split-mark-done')).toHaveLength(2)
    expect(split).toHaveTextContent('Suggestions only. You move the money yourself.')
  })

  it('shows spending past the usual in amber', async () => {
    const lines = SPLIT.lines.map((line) =>
      line.kind === 'everyday' ? { ...line, doneCents: 56_000 } : line,
    )
    show(playbookOf({ split: { ...SPLIT, lines } }))
    const row = rowOf(await card(), 'Your usual spending')
    expect(within(row).getByText('$60 past your usual so far')).toHaveClass('is-over')
  })

  it('warns when bills, minimums and everyday spending outrun the paycheck', async () => {
    show(playbookOf({ split: { ...SPLIT, shortCents: 9_000 } }))
    expect(await card()).toHaveTextContent(
      'Bills, card minimums and your usual spending come to $90 more than this paycheck',
    )
  })

  it('leaves out the step count when there is no step to take', async () => {
    const lines = SPLIT.lines.filter((line) => line.kind === 'everyday')
    show(playbookOf({ split: { ...SPLIT, lines } }))
    expect(await card()).not.toHaveTextContent('done')
  })

  it('opens the math from the paycheck to each job', async () => {
    const user = show(playbookOf({ split: SPLIT }))
    await user.click(within(await card()).getByRole('button'))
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
