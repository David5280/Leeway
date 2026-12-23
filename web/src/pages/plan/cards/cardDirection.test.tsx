// Are your cards going down? (CardDirection.tsx) at the top of Paying off your
// debts: the answer, a row a paycheck with its two bars, and what to do next.

import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { paths } from '../../../routes'
import { cardDirection } from '../../../test/cardDirection'
import { settingsHandlers } from '../../../test/fake'
import { debtPlans, planServer, renderPlanning } from '../../../test/planning'

const NAME = 'Are your cards going down?'

function show(fields: Parameters<typeof cardDirection>[0] = {}) {
  planServer({
    ...settingsHandlers(),
    get_money_plan: () => null,
    get_card_direction: () => cardDirection(fields),
    plan_debt_payoff: () => ({
      ...debtPlans([]),
      yourPlan: {
        cardPlan: 'statement',
        debtFreeDate: '2027-03-01',
        months: 4,
        totalInterestCents: 9_000,
        monthlyPaymentCents: 80_000,
      },
    }),
  })
  renderPlanning(paths.cardPayoff())
  return screen.findByRole('region', { name: NAME })
}

describe('CardDirection', () => {
  it('answers no, in red, with what is owed now and then', async () => {
    const card = await show()
    expect(card).toHaveTextContent('No, up$500')
    expect(within(card).getByText('$500', { selector: '.cost-lead *' })).toHaveClass(
      'money-problem',
    )
    expect(card).toHaveTextContent('You owe $4,000. On Oct 16 it was $3,500.')
  })

  it('shows each paycheck, what went on against what was paid, on one scale', async () => {
    const card = await show()
    const list = within(card).getByRole('list', { name: 'Each paycheck' })
    const rows = within(list).getAllByRole('listitem')
    expect(rows.map((row) => row.textContent)).toEqual([
      'Oct 16 to Oct 29up $1,000Put on$1,000Paid$0',
      'Oct 30 to Nov 12down $800Put on$500Paid$1,300',
      'Since Nov 13up $300Put on$300Paid$0',
    ])
    const bars = [...rows[1]!.querySelectorAll<HTMLElement>('.flow-bar')]
    const widths = bars.map((bar) => Math.round(parseFloat(bar.style.getPropertyValue('--w'))))
    expect(widths).toEqual([38, 100])
  })

  it('says what turns it around, and what the payoff date leaves out', async () => {
    const card = await show()
    expect(card).toHaveTextContent('What turns it around')
    expect(card).toHaveTextContent('Keep new charges under about $570 until Nov 27')
    expect(
      await within(card).findByText(/^The Mar 2027 payoff date only holds once new charges/),
    ).toBeInTheDocument()
  })

  it('answers yes, in green, and leaves the payoff date alone', async () => {
    const card = await show({ changeCents: -50_000, startedCents: 450_000 })
    expect(card).toHaveTextContent('Yes, down$500')
    expect(within(card).getByText('$500', { selector: '.cost-lead *' })).toHaveClass('money-in')
    expect(card).toHaveTextContent('Keep it going')
    expect(card).not.toHaveTextContent('payoff date')
  })

  it('says so when nothing moved, and gives no advice without a plan', async () => {
    const card = await show({ changeCents: 0, startedCents: 400_000, room: null })
    expect(card).toHaveTextContent('No, about the same')
    expect(card).not.toHaveTextContent('What turns it around')
  })

  it('opens how the amount owed adds up', async () => {
    const card = await show()
    await userEvent.click(within(card).getByRole('button', { name: /Are your cards going down/ }))
    const sheet = await screen.findByRole('dialog')
    expect(sheet).toHaveTextContent('Owed on Oct 16')
    expect(sheet).toHaveTextContent('Pending charges join once they post.')
  })
})
