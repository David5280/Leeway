// The paycheck plan on Home: what to pay before payday, step by step, and
// what the chosen card plan gets the owner beside paying only the minimums.
// The words themselves are tested in homePlanText.test.ts.

import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Playbook } from '../../api/client'
import { fakeServer, renderSignedIn, settingsWith } from '../../test/fake'
import { exampleHorizon, pacedHorizon } from '../../test/horizon'
import { moneyPlan, planOption } from '../../test/moneyPlan'
import { planOf, playbookOf, SPLIT } from '../../test/playbook'
import type { MoneyPlan } from '../plan/cards/planText'
import { HomePlan } from './HomePlan'

afterEach(() => vi.unstubAllGlobals())

function show(playbook: Playbook, plan: MoneyPlan | null = moneyPlan(), cardPlan = 'statement') {
  fakeServer({ get_payday_playbook: () => playbook, get_money_plan: () => plan })
  return renderSignedIn(<HomePlan />, {
    settings: settingsWith({ savingsPlan: { cardPlan } }),
  })
}

/** Lets the reads settle before checking that nothing was drawn. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

describe('HomePlan', () => {
  it('lists each step with its short words, amount and where it stands', async () => {
    show(playbookOf({ split: SPLIT, today: '2026-11-18' }))
    const card = await screen.findByRole('region', { name: 'Pay these before payday' })
    expect(card).toHaveTextContent('1 of 3 done')
    const rows = card.querySelectorAll('.job-row')
    expect([...rows].map((row) => row.textContent)).toEqual([
      'Bills this paycheck pays2 bills, each listed under Spending.$1,260.00$60.00 of $1,260.00 so far',
      'Acme Card$40.00 minimum plus $160.00 extra, saves about $3 a month in interest.$200.00$50.00 of $200.00 so far',
      'Emergency fundWhy Emergency fund.$140Done',
    ])
    expect(rows[2]).toHaveClass('is-done')
    // How much to move to savings, the same row Plan shows.
    expect(within(card).getByRole('group', { name: 'Move to savings' })).toHaveTextContent(
      'Move to savings$140',
    )
    // Every dollar flowing into its step, drawn above the rows that say it in words.
    expect(card.querySelectorAll('.dollar-flow .flow-label')).toHaveLength(5)
  })

  it('looks to the next paycheck once every card is paid, and not before', async () => {
    const paid = {
      ...SPLIT,
      lines: SPLIT.lines.map((line) =>
        line.kind === 'debt' ? { ...line, doneCents: line.amountCents, done: true } : line,
      ),
    }
    const playbook = playbookOf({ split: paid })
    fakeServer({
      get_payday_playbook: () => playbook,
      get_money_plan: () => null,
      get_horizon: () => exampleHorizon({ now: { moves: [] } }),
    })
    const { unmount } = renderSignedIn(<HomePlan />)
    expect(await screen.findByText(/Your Mar 20 paycheck/)).toHaveTextContent(
      'Your Mar 20 paycheck runs about $300 short',
    )
    unmount()

    const server = fakeServer({ get_payday_playbook: () => playbookOf({ split: SPLIT }) })
    renderSignedIn(<HomePlan />)
    await screen.findByRole('region', { name: 'Pay these before payday' })
    expect(server.actions('get_horizon')).toHaveLength(0)
  })

  it('opens the math of every dollar from the steps card', async () => {
    show(playbookOf({ split: SPLIT }))
    const card = await screen.findByRole('region', { name: 'Pay these before payday' })
    await userEvent.click(within(card).getAllByRole('button')[0]!)
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })

  it('sets the chosen plan beside the minimums, then when each card is paid off', async () => {
    show(playbookOf({ split: SPLIT }))
    const card = await screen.findByRole('region', { name: 'What your plan gets you' })
    expect(card).toHaveTextContent(
      'Cards paid off Jun 2027, and $1,260 less interest than paying minimums.',
    )
    expect(card).toHaveTextContent('Your planJun 2027$250 interest in all')
    expect(card).toHaveTextContent('Minimums onlyDec 2030$1,510 interest in all')
    expect(card.querySelectorAll('.payoff-fast.is-slow')).toHaveLength(1)
    expect(card).toHaveTextContent('Acme CardMay 2027$210 interest until then')
  })

  it('says when their usual spending would get there instead', async () => {
    fakeServer({
      get_payday_playbook: () => playbookOf({ split: SPLIT }),
      get_money_plan: () => moneyPlan(),
      get_horizon: () => pacedHorizon(60_000),
    })
    renderSignedIn(<HomePlan />)
    const card = await screen.findByRole('region', { name: 'What your plan gets you' })
    await waitFor(() => expect(card).toHaveTextContent('The way you usually spend, it is'))
  })

  it("says how the plan stands for the owner's debt free date when one is set", async () => {
    const goal = { by: '2027-03-01', onTrack: false, fromFunCents: 20_000 }
    show(playbookOf({ split: SPLIT }), moneyPlan({ debtFreeGoal: goal }))
    const card = await screen.findByRole('region', { name: 'What your plan gets you' })
    expect(card).toHaveTextContent(
      'Your date: Not on track for Mar 2027 with your pay as it is, with $200 a paycheck less fun money.',
    )
  })

  it('draws one bar when the minimums are the plan', async () => {
    show(playbookOf({ split: SPLIT }), moneyPlan(), 'minimums')
    const card = await screen.findByRole('region', { name: 'What your plan gets you' })
    expect(card).toHaveTextContent('Cards paid off Dec 2030.')
    expect(card).not.toHaveTextContent('Minimums only')
    expect(card.querySelectorAll('.payoff-fast.is-slow')).toHaveLength(0)
  })

  it('leaves out what the plan gets you without card debt', async () => {
    const plan = moneyPlan()
    plan.options = plan.options.map((option) =>
      planOption(option.cardPlan, {
        outlook: { ...option.outlook, months: 0, debts: [] },
      }),
    )
    show(playbookOf({ split: SPLIT }), plan)
    await screen.findByRole('region', { name: 'Pay these before payday' })
    await settle()
    expect(screen.queryByRole('region', { name: 'What your plan gets you' })).toBeNull()
  })

  it('leaves out what the plan gets you until the money plan is worked out', async () => {
    show(playbookOf({ split: SPLIT }), null)
    await screen.findByRole('region', { name: 'Pay these before payday' })
    await settle()
    expect(screen.queryByRole('region', { name: 'What your plan gets you' })).toBeNull()
  })

  it('draws nothing until there is pay and a split', async () => {
    const { container } = show(playbookOf())
    await settle()
    expect(container).toBeEmptyDOMElement()
    show(playbookOf({ split: SPLIT, plan: planOf(undefined, null) }))
    await settle()
    await waitFor(() => expect(screen.queryByRole('region')).toBeNull())
  })
})
