// Move to savings, at the foot of Every dollar's job: how much to move this
// paycheck and where, or why it is $0 and when savings starts, with how
// full the emergency fund is. With no savings account it asks for one
// instead of counting checking.

import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Playbook } from '../../../api/client'
import { EVERYDAY, offerView } from '../../../test/emergency'
import type { Handlers } from '../../../test/fake'
import { debtPlans, planServer, renderPlanning } from '../../../test/planning'
import { playbookOf, SPLIT, SPLIT_JOBS } from '../../../test/playbook'

function show(playbook: Playbook, handlers: Handlers = {}) {
  const server = planServer({ get_payday_playbook: () => playbook, ...handlers })
  renderPlanning('/plan')
  return server
}

const row = () => screen.findByRole('group', { name: 'Move to savings' })

/** SPLIT with nothing for savings: its card gets extra and the fund's line is gone. */
const CARDS_FIRST = playbookOf({
  split: { ...SPLIT, lines: SPLIT.lines.filter((line) => line.kind !== 'emergency_fund') },
  jobs: SPLIT_JOBS.filter((job) => job.kind !== 'saving'),
})

/** The money plan clearing the cards in March 2027. */
const CLEARED_IN_MARCH = {
  ...debtPlans([]),
  yourPlan: {
    cardPlan: 'statement' as const,
    debtFreeDate: '2027-03-01',
    months: 4,
    totalInterestCents: 12_000,
    monthlyPaymentCents: 60_000,
  },
}

describe('Move to savings', () => {
  it("moves the saving job's amount to the fund's account, with how far it has got", async () => {
    show(playbookOf({ split: SPLIT }), { get_emergency_fund: () => offerView() })
    const savings = await row()
    expect(savings).toHaveTextContent('Move to savings$140')
    expect(savings).toHaveTextContent('Moved $140 so far.')
    expect(await screen.findByText('Move it to Rainy Day.')).toBeInTheDocument()
    expect(savings).toHaveTextContent('Emergency fund: $500 of $2,000')
    // $500 of $2,000 is a quarter full.
    expect(savings.querySelector<HTMLElement>('.split-fill')!.style.width).toBe('25%')
  })

  it('says cards come first, naming the first, and when savings starts', async () => {
    const server = show(CARDS_FIRST, { plan_debt_payoff: () => CLEARED_IN_MARCH })
    const savings = await row()
    expect(savings).toHaveTextContent('Move to savings$0')
    expect(
      await screen.findByText(
        "Your plan pays cards first, starting with Acme Card, which costs about $40 a month in interest. Savings starts once they're paid off, about Mar 2027.",
      ),
    ).toBeInTheDocument()
    expect(server.actions('plan_debt_payoff')).toEqual([{}])
  })

  it('asks for a savings account rather than counting checking', async () => {
    const onlyChecking = offerView({ savedCents: 0, accounts: [EVERYDAY] })
    show(CARDS_FIRST, { get_emergency_fund: () => onlyChecking })
    const savings = await row()
    const link = await screen.findByRole('link', { name: 'Link a savings account' })
    expect(link).toHaveAttribute('href', '/settings/banks')
    expect(savings).toHaveTextContent('Emergency fund: $0 of $2,000')
    expect(savings).not.toHaveTextContent('Everyday')
  })

  it('names no account to move nothing to, and no date savings starts before one is known', async () => {
    show(CARDS_FIRST, { get_emergency_fund: () => offerView() })
    const savings = await row()
    await screen.findByText('Emergency fund: ', { exact: false })
    expect(savings).not.toHaveTextContent('Move it to')
    expect(savings).not.toHaveTextContent('Savings starts')
  })

  it('leaves the fund out while there is none to show', async () => {
    const server = show(playbookOf({ split: SPLIT }))
    const savings = await row()
    expect(server.actions('plan_debt_payoff')).toEqual([])
    expect(savings).not.toHaveTextContent('Emergency fund:')
  })
})
