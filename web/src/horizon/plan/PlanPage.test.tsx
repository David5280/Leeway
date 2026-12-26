import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { Playbook } from '../../api/client'
import type { MoneyPlan } from '../../pages/plan/cards/planText'
import { failing, renderSignedIn, type Handlers } from '../../test/fake'
import { exampleHorizon } from '../../test/horizon'
import { moneyPlan, planOption } from '../../test/moneyPlan'
import { goal, planServer } from '../../test/planning'
import { PAST_PLAN, playbookOf, SPLIT } from '../../test/playbook'
import type { Horizon } from '../outcome'
import { PlanPage } from './PlanPage'

interface Served {
  playbook?: Playbook
  plan?: MoneyPlan | null
  horizon?: Horizon
}

async function openPlan(
  {
    playbook = playbookOf({ split: SPLIT }),
    plan = moneyPlan(),
    horizon = exampleHorizon(),
  }: Served = {},
  overrides = {},
  handlers: Handlers = {},
) {
  const server = planServer(
    {
      get_payday_playbook: () => playbook,
      get_money_plan: () => plan,
      get_horizon: () => horizon,
      list_goals: () => [],
      reorder_goals: () => ({ goals: [], monthlyCents: 0 }),
      ...handlers,
    },
    overrides,
  )
  renderSignedIn(<PlanPage />, { route: '/horizon/plan' })
  const heading = await screen.findByRole('heading', { level: 1 })
  return { server, heading }
}

type Lines = typeof SPLIT.lines
const withLines = (change: (line: Lines[number]) => Partial<Lines[number]>, extra = {}) =>
  playbookOf({
    split: { ...SPLIT, ...extra, lines: SPLIT.lines.map((line) => ({ ...line, ...change(line) })) },
  })

const why = () => document.querySelector('.hz-why')!.textContent
const readout = () => screen.getByRole('region', { name: 'Where things stand' })
const flow = () => screen.getByRole('region', { name: 'Every dollar’s job' })
const job = (name: RegExp) => within(flow()).getByRole('button', { name })

describe('the answer', () => {
  it('says what still has to go out, how many steps are done and what is due next', async () => {
    const { heading } = await openPlan()
    expect(heading).toHaveTextContent('$1,350 of this paycheck still has to go out')
    expect(why()).toBe('2 of 4 steps are done. Next due is Rent, $1,200.00 by Nov 20.')
  })

  it('says so once everything is sent', async () => {
    const { heading } = await openPlan({
      playbook: withLines((line) => ({ done: line.kind !== 'fun' && line.kind !== 'essentials' })),
    })
    expect(heading).toHaveTextContent('Every dollar of this paycheck is where it should be')
    expect(why()).toContain('What is left to spend is yours until Nov 27.')
  })

  it('is plain when the musts outrun the money', async () => {
    await openPlan({ playbook: withLines(() => ({}), { shortCents: 30_000 }) })
    expect(why()).toMatch(/^Bills, card minimums and essentials come to \$300 more/)
    expect(document.querySelector('.hz-source-short')).not.toBeNull()
  })

  it('leaves the steps out when there are none', async () => {
    const lines = SPLIT.lines.filter((line) => line.kind === 'fun')
    await openPlan({ playbook: playbookOf({ split: { ...SPLIT, lines } }) })
    expect(why()).toBe('What is left to spend is yours until Nov 27.')
  })

  it('asks for the pay when there is no paycheck to plan', async () => {
    const { heading } = await openPlan({ playbook: playbookOf() })
    expect(heading).toHaveTextContent('Tell Leeway when you get paid')
    expect(await screen.findByRole('region', { name: 'Your pay' })).toBeVisible()
  })

  it('says why when the plan cannot be read', async () => {
    planServer(
      { list_goals: () => [] },
      { '/api/actions/get_payday_playbook': failing('No answer.') },
    )
    renderSignedIn(<PlanPage />, { route: '/horizon/plan' })
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Leeway couldn’t read your plan just now. No answer.',
    )
  })
})

describe('every dollar’s job', () => {
  it('lists each job with its amount and how far it has got, the bills as one', async () => {
    await openPlan()
    const jobs = within(flow()).getAllByRole('button')
    expect(jobs.map((one) => one.textContent)).toEqual([
      'Bills this paycheck pays$1,260.00 $1,200 to go',
      'Acme Card$200.00 $150 to go',
      'Essentials$400 $150 left',
      'Fun money$100 $40 left',
      'Emergency fund$140  Done',
    ])
  })

  it('says a step has not begun, and how far spending is past its limit', async () => {
    await openPlan({
      playbook: withLines((line) => {
        if (line.kind === 'debt') return { doneCents: 0 }
        return line.kind === 'fun' ? { doneCents: 12_500 } : {}
      }),
    })
    expect(job(/Acme Card/)).toHaveTextContent('Not yet')
    expect(job(/Fun money/)).toHaveTextContent('$25 past it')
    await userEvent.click(job(/Fun money/))
    expect(readout()).toHaveTextContent('Planned$100Spent so far$125Past it$25')
  })

  it('says what stays in checking for a later paycheck, and which one', async () => {
    await openPlan({
      playbook: withLines((line) =>
        line.kind === 'emergency_fund'
          ? { kind: 'next_bills', forPayday: '2026-12-11', doneCents: 0, done: false }
          : {},
      ),
    })
    expect(job(/Emergency fund/)).toHaveTextContent('$140.00 stays in checking')
    await userEvent.click(job(/Emergency fund/))
    expect(readout()).toHaveTextContent('Stays in checking$140')
    expect(readout()).toHaveTextContent('It is for your Dec 11 paycheck.')
  })

  it('tells how the paycheck stands until a job is pressed, and again after', async () => {
    await openPlan()
    expect(readout()).toHaveTextContent('This paycheck, Nov 13 to Nov 26')
    expect(readout()).toHaveTextContent('To plan with$2,100Sent so far$250Left to spend$190')
    await userEvent.click(job(/Acme Card/))
    expect(job(/Acme Card/)).toHaveAttribute('aria-pressed', 'true')
    expect(readout()).toHaveTextContent('Planned$200Sent so far$50To go$150')
    expect(readout()).toHaveTextContent('$40.00 minimum plus $160.00 extra.')
    expect(readout()).toHaveTextContent('Due Nov 24.')
    await userEvent.click(job(/Acme Card/))
    expect(readout()).toHaveTextContent('This paycheck')
  })
})

describe('the ways to pay the cards', () => {
  const plans = () => screen.findByRole('region', { name: 'Three ways to pay your cards' })
  const pressed = async (name: RegExp) =>
    userEvent.click(within(await plans()).getByRole('button', { name }))

  it('sets the three beside each other, the owner’s own marked', async () => {
    await openPlan()
    const [first, second, third] = within(await plans()).getAllByRole('button')
    expect(first).toHaveTextContent(
      'Split with savings Your planDebt free Aug 2027 $310 of interest',
    )
    expect(second).toHaveTextContent('Debt free Jun 2027 $250 of interest')
    expect(third).toHaveTextContent('Debt free Dec 2030 $1,510 of interest')
    expect(await plans()).toHaveTextContent('$2,000 owed now')
    expect(screen.queryByRole('button', { name: 'Make this my plan' })).toBeNull()
  })

  it('says what another costs before it can be made the plan, and keeps it on a press', async () => {
    const { server } = await openPlan()
    await pressed(/Minimum payments/)
    expect(await plans()).toHaveTextContent(
      'Against your plan, it costs $1,200 more in interest and sends $541 less to your cards from this paycheck.',
    )
    expect(server.actions('update_settings')).toEqual([])
    await pressed(/Make this my plan/)
    expect(server.actions('update_settings')).toEqual([{ savingsPlan: { cardPlan: 'minimums' } }])
  })

  it('warns when paying in full does not fit this paycheck', async () => {
    await openPlan()
    await pressed(/Pay statements in full/)
    expect(await plans()).toHaveTextContent('it costs $60 less in interest and sends $591 more')
    expect(await plans()).toHaveTextContent(
      'This paycheck leaves $818.00 of your statements unpaid.',
    )
  })

  it('is left out with nothing owed, and with too little to compare', async () => {
    const paid = planOption('split')
    const none = { ...paid, outlook: { ...paid.outlook, months: 0, owedByMonth: [0] } }
    const { heading } = await openPlan({ plan: moneyPlan({ options: [none] }) })
    await screen.findByRole('region', { name: 'Your list, in your order' })
    expect(heading).toBeVisible()
    expect(screen.queryByRole('region', { name: 'Three ways to pay your cards' })).toBeNull()
  })
})

describe('the owner’s list', () => {
  const list = () => screen.findByRole('region', { name: 'Your list, in your order' })
  const move = async (name: string) =>
    userEvent.click(within(await list()).getByRole('button', { name }))
  const keep = () => screen.queryByRole('button', { name: 'Keep my goals in this order' })

  it('keeps the goals in a new order on a press, never the cards’ place', async () => {
    const { server } = await openPlan()
    // The cards one down: nothing of the goals' own to keep.
    await move('Move Debt paid off down')
    expect(keep()).toBeNull()
    for (let up = 0; up < 3; up++) await move('Move New roof up')
    await userEvent.click(keep()!)
    await waitFor(() =>
      expect(server.actions('reorder_goals')).toEqual([{ ids: ['roof', 'trip'] }]),
    )
    await waitFor(() => expect(keep()).toBeNull())
  })

  it('puts the order back, and says why, when it cannot be kept', async () => {
    await openPlan({}, { '/api/actions/reorder_goals': failing('Not now.') })
    await move('Move New roof up')
    await move('Move New roof up')
    await userEvent.click(keep()!)
    expect(await screen.findByText('Not now.')).toBeVisible()
    expect(keep()).toBeNull()
  })
})

describe('what the plan is built from', () => {
  const cards = () => screen.getByRole('region', { name: 'What it is built from' })
  const newPurchase = () => screen.findByRole('region', { name: 'Save for a purchase' })

  it('holds the afford check, the pay, the paystub, the yearly costs and the goals', async () => {
    await openPlan()
    for (const name of ['Can I afford it?', 'Your pay', 'Your paystub', 'Your goals']) {
      expect(await within(cards()).findByRole('region', { name })).toBeVisible()
    }
    expect(await within(cards()).findByRole('button', { name: 'Add a yearly cost' })).toBeVisible()
  })

  it('opens a new goal from the owner’s list', async () => {
    await openPlan()
    await userEvent.click(await screen.findByRole('button', { name: 'Save for something new' }))
    expect(await newPurchase()).toBeVisible()
  })

  it('leaves the goals’ order to the list above, not a card of its own', async () => {
    const goals = [
      goal({ name: 'Trip', targetCents: 100_000 }),
      goal({ name: 'Roof', targetCents: 400_000 }),
    ]
    await openPlan({}, {}, { list_goals: () => goals })
    await within(cards()).findByText('Roof')
    expect(screen.queryByRole('region', { name: 'Which goal comes first?' })).toBeNull()
  })
})

describe('the last paycheck', () => {
  it('says how it ended against its plan', async () => {
    await openPlan({ playbook: { ...playbookOf({ split: SPLIT }), closeOut: PAST_PLAN } })
    const last = screen.getByRole('region', { name: 'Your last paycheck ended' })
    expect(last).toHaveTextContent('$50 past its plan')
    expect(last).toHaveTextContent('$450 spent of the $400 it had for spending, Oct 30 to Nov 12.')
  })

  it('says what it had to spare, or nothing while it is not known', async () => {
    await openPlan()
    expect(screen.getByRole('region', { name: 'Your last paycheck ended' })).toHaveTextContent(
      '$44 to spare',
    )
  })

  it('is left out while there is none', async () => {
    await openPlan({ playbook: { ...playbookOf({ split: SPLIT }), closeOut: null } })
    await waitFor(() => expect(screen.queryByRole('region', { name: /last paycheck/ })).toBeNull())
  })
})
