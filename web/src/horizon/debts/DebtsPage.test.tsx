import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { payoffMonth, type Debt } from '../../../../server/src/domain/payoff'
import type { DebtPlans, Settings } from '../../api/client'
import { monthYear } from '../../lib/format'
import type { CardDirection } from '../../pages/plan/cards/directionText'
import { cardDirection } from '../../test/cardDirection'
import { failing, renderSignedIn, settingsHandlers, settingsWith } from '../../test/fake'
import { exampleHorizon } from '../../test/horizon'
import { moneyPlan } from '../../test/moneyPlan'
import { bill, debtPlans, planServer } from '../../test/planning'
import { withFreed } from '../spending/freedMonth'
import type { Horizon } from '../outcome'
import { DebtsPage } from './DebtsPage'
import { payoffOf } from './payoff'

const CAR: Debt = {
  id: 'car',
  name: 'Car loan',
  type: 'loan',
  aprBps: 490,
  balanceCents: 900_000,
  minimumCents: 45_000,
}

/** The example with less free each month, so its cards take a while; nothing sent today. */
function slowHorizon(freeCents = 40_000): Horizon {
  const horizon = structuredClone(withFreed(exampleHorizon(), freeCents - 110_000))
  const ahead = horizon.ahead!
  return { ...horizon, ahead: { ...ahead, choice: { ...ahead.choice, toCardsCents: 0 } } }
}

/** A debt so large that its minimums alone never clear it within fifty years. */
function endless(): Horizon {
  const horizon = slowHorizon(0)
  const { facts, choice } = horizon.ahead!
  facts.minimumsOnly = true
  facts.debts = [{ ...facts.debts[1]!, paydownCents: 200_000_000 }]
  choice.order = ['trip', 'fund', 'roof', 'cards']
  return horizon
}

const cardsOf = (horizon: Horizon): Debt[] =>
  horizon.ahead!.facts.debts.map((debt) => ({
    id: debt.accountId,
    name: debt.name,
    type: 'credit',
    aprBps: debt.aprBps!,
    balanceCents: Math.max(debt.paydownCents, debt.statementCents),
    minimumCents: null,
  }))

interface Served {
  horizon?: Horizon
  bills?: ReturnType<typeof bill>[]
  direction?: CardDirection | null
  plans?: DebtPlans
  settings?: Settings
}

async function openDebts({
  horizon = slowHorizon(),
  plans = debtPlans(cardsOf(horizon)),
  settings = settingsWith({}),
  bills = [],
  direction = null,
}: Served = {}) {
  const server = planServer({
    ...settingsHandlers(settings),
    get_horizon: () => horizon,
    plan_debt_payoff: () => plans,
    get_card_direction: () => direction,
    get_unusual_spending: () => ({ holidays: null, oneOffs: [] }),
    list_bills: () => ({ bills, ended: [], monthlyCents: 0, subscriptionsMonthlyCents: 0 }),
    get_money_plan: ({ debtFreeBy }: { debtFreeBy?: string }) =>
      debtFreeBy
        ? moneyPlan({ debtFreeGoal: { by: debtFreeBy, onTrack: true, fromFunCents: 9_000 } })
        : null,
  })
  renderSignedIn(<DebtsPage />, { route: '/plan/cards', settings })
  await screen.findByRole('heading', { level: 1 })
  return { server, user: userEvent.setup() }
}

const heading = () => screen.getByRole('heading', { level: 1 })
const why = () => document.querySelector('.hz-why')!
const readout = () => screen.getByRole('region', { name: 'Where things stand' })
const falling = () => screen.getByRole('region', { name: 'What you owe, month by month' })
const gone = () => screen.getByRole('region', { name: 'When each is gone' })
const paid = () => within(falling()).getByRole('slider', { name: /^Paying/ })
const slide = (slider: HTMLElement, value: number) =>
  fireEvent.change(slider, { target: { value } })
const lookAtMonth = (value: number) =>
  slide(screen.getByRole('slider', { name: 'The month to look at' }), value)

describe('the answer', () => {
  it('gives the month the plan clears them all, and what it takes', async () => {
    const horizon = slowHorizon()
    await openDebts({ horizon })
    const { months, monthlyCents } = payoffOf(horizon, 0)!
    const date = monthYear(payoffMonth(horizon.today, months)!, 'en-US')
    expect(heading()).toHaveTextContent(`Debt free in ${date}`)
    expect(why()).toHaveTextContent(`You owe $8,000 on 2 debts. At $${monthlyCents / 100} a month`)
  })

  it('sets apart a loan too cheap to rush, with its own last month', async () => {
    const horizon = slowHorizon()
    await openDebts({ horizon, plans: debtPlans([...cardsOf(horizon), CAR]) })
    expect(heading()).toHaveTextContent(/^Your costly debt is gone in/)
    await waitFor(() => expect(why()).toHaveTextContent('charging 6% or more'))
    expect(why()).toHaveTextContent(/Car loan runs on its own schedule until \w+ \d{4}\./)
  })

  it('says so when today’s payment clears everything', async () => {
    const horizon = slowHorizon()
    horizon.ahead!.choice.toCardsCents = 9_000_000
    await openDebts({ horizon })
    expect(heading()).toHaveTextContent('You are debt free today')
    expect(why()).toHaveTextContent('the $8,000 you owe is paid off')
    expect(screen.queryByRole('slider', { name: /^Paying/ })).toBeNull()
    expect(gone()).toHaveTextContent('Paid off today')
  })

  it('never says debt free while a loan is left out of it', async () => {
    const horizon = slowHorizon()
    const boat = { billId: 'boat', name: 'Boat loan', monthlyCents: 21_000, isLoan: true }
    const cards = { ...debtPlans(cardsOf(horizon)), leftOut: [boat] }
    await openDebts({ horizon, plans: cards })
    await waitFor(() => expect(heading()).toHaveTextContent(/^Your cards are paid off in/))
    expect(why()).toHaveTextContent('This leaves out what’s left on Boat loan.')
  })

  it('names what it can see when a loan it counts goes with the cards', async () => {
    const horizon = slowHorizon()
    const boat = { billId: 'boat', name: 'Boat loan', monthlyCents: 21_000, isLoan: true }
    const plans = { ...debtPlans(cardsOf(horizon)), leftOut: [boat] }
    plans.debts[0]!.type = 'loan'
    await openDebts({ horizon, plans })
    await waitFor(() => expect(heading()).toHaveTextContent(/^The debt Leeway can see is gone in/))
  })

  it('says so when the pace never gets there', async () => {
    const horizon = endless()
    await openDebts({ horizon })
    expect(heading()).toHaveTextContent('This pace never gets there')
    expect(gone()).toHaveTextContent('Never at this pace')
    expect(readout()).toHaveTextContent('is never paid off at this pace.')
  })
})

describe('what the cards really did', () => {
  it('stands under the plan once, and in no card below', async () => {
    await openDebts({ direction: cardDirection() })
    const lately = await screen.findByRole('region', { name: 'Are your cards going down?' })
    expect(lately).toHaveTextContent('No, up $500')
    expect(lately.compareDocumentPosition(falling())).toBe(Node.DOCUMENT_POSITION_PRECEDING)
  })

  it('is there too when nothing is worth paying early', async () => {
    const horizon = slowHorizon()
    horizon.ahead!.facts.debts = []
    await openDebts({ horizon, direction: cardDirection(), plans: debtPlans([CAR]) })
    expect(
      await screen.findByRole('region', { name: 'Are your cards going down?' }),
    ).toBeInTheDocument()
  })
})

describe('moving along the months', () => {
  it('starts today, with what is paid and the interest to come', async () => {
    await openDebts()
    expect(readout()).toHaveTextContent('TodayYou owe$8,000')
    expect(readout()).toHaveTextContent(/Extra goes to Old card first\./)
  })

  it('tells what is still owed in a month, and which debts are gone', async () => {
    const horizon = slowHorizon()
    await openDebts({ horizon })
    const { debts, months } = payoffOf(horizon, 0)!
    const [first, last] = debts
    lookAtMonth(1)
    expect(readout()).toHaveTextContent('Down by')
    expect(readout()).toHaveTextContent(`${first!.name} is the first to go, in`)
    lookAtMonth(first!.months!)
    expect(readout()).toHaveTextContent(`${first!.name} is gone. ${last!.name} is next, in`)
    lookAtMonth(months!)
    expect(readout()).toHaveTextContent('Everything is paid off.')
  })

  it('names the loan extra goes to when another is gone sooner', async () => {
    const horizon = slowHorizon()
    horizon.ahead!.facts.debts[0]!.statementCents = 5_000
    await openDebts({ horizon })
    expect(readout()).toHaveTextContent(
      /Extra goes to Old card first\. Everyday card is the first to go, in/,
    )
  })
})

describe('paying more or less', () => {
  it('says what an extra dollar saves, and what beats it', async () => {
    const horizon = slowHorizon()
    await openDebts({ horizon })
    expect(falling()).toHaveTextContent(
      'Each extra dollar goes to Old card and saves 28% a year, for certain.',
    )
    expect(falling()).not.toHaveTextContent('What your job adds')
  })

  it('puts an employer’s match ahead of it', async () => {
    const horizon = slowHorizon()
    const match = { kind: 'match', accountId: null, name: null, percent: 50, range: null } as const
    await openDebts({
      horizon: { ...horizon, nextDollar: { uses: [match], close: false } },
    })
    expect(falling()).toHaveTextContent('What your job adds to your retirement plan still beats it')
  })

  it('moves the date, the interest and the bars as it slides, and back', async () => {
    const { user } = await openDebts()
    const before = heading().textContent
    slide(paid(), 20_000)
    expect(heading().textContent).not.toBe(before)
    expect(falling()).toHaveTextContent('$200 more than your plan')
    expect(falling()).toHaveTextContent('The dashed line is your plan.')
    expect(falling()).toHaveTextContent(
      /You are done \d+ months sooner and save \$[\d,]+ of interest\./,
    )
    expect(screen.getByRole('link', { name: 'Find $200 in your spending' })).toHaveAttribute(
      'href',
      '/spending',
    )
    slide(paid(), -5_000)
    expect(falling()).toHaveTextContent('$50 less than your plan')
    expect(falling()).toHaveTextContent(/months? later and pay \$[\d,]+ more in interest\./)
    expect(screen.queryByRole('link', { name: /in your spending/ })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Back to your plan' }))
    expect(heading().textContent).toBe(before)
  })

  it('tries an amount with one press, and undoes it with another', async () => {
    const { user } = await openDebts()
    const try100 = () => screen.getByRole('button', { name: /^\$100 more/ })
    expect(try100()).toHaveTextContent(/months sooner, saves \$/)
    await user.click(try100())
    expect(try100()).toHaveAttribute('aria-pressed', 'true')
    expect(paid()).toHaveValue('10000')
    await user.click(try100())
    expect(paid()).toHaveValue('0')
  })

  it('tells when more a month gets to a date the plan never reaches', async () => {
    await openDebts({ horizon: endless() })
    expect(screen.getByRole('button', { name: /^\$50 more/ })).toHaveTextContent('Gets you there')
    slide(paid(), 2_500)
    expect(falling()).toHaveTextContent('That gets you there.')
    expect(heading()).toHaveTextContent('Debt free in')
  })
})

describe('aiming for the month it gets to', () => {
  it('says what it takes from fun money, then saves it on a press', async () => {
    const horizon = slowHorizon()
    const { server, user } = await openDebts({ horizon })
    slide(paid(), 20_000)
    const by = payoffMonth(horizon.today, payoffOf(horizon, 20_000)!.months)!
    const month = monthYear(by, 'en-US')
    const aim = screen.getByRole('button', { name: `Aim for ${month}` })
    expect(
      await screen.findByText(`On track for ${month}, with $90 a paycheck less fun money.`),
    ).toBeInTheDocument()
    expect(server.actions('update_settings')).toEqual([])
    await user.click(aim)
    await waitFor(() =>
      expect(server.actions('update_settings')).toEqual([{ savingsPlan: { debtFreeBy: by } }]),
    )
    // The plan goes there itself now, so the slider is back on it.
    await waitFor(() => expect(paid()).toHaveValue('0'))
  })

  it('is not offered on a plan that pays only the minimums', async () => {
    await openDebts({ settings: settingsWith({ savingsPlan: { cardPlan: 'minimums' } }) })
    slide(paid(), 20_000)
    expect(screen.queryByRole('button', { name: /^Aim for/ })).toBeNull()
  })
})

describe('with nothing to pay early', () => {
  const without = (changes: Partial<Horizon['ahead'] & object> = {}): Horizon => {
    const horizon = slowHorizon()
    const { facts } = horizon.ahead!
    return { ...horizon, ahead: { ...horizon.ahead!, facts: { ...facts, debts: [] }, ...changes } }
  }

  it('says there is no debt', async () => {
    await openDebts({ horizon: without(), plans: debtPlans([]) })
    expect(heading()).toHaveTextContent('You have no debt to pay down')
    expect(screen.queryByRole('region', { name: 'When each is gone' })).toBeNull()
  })

  it('says only the cards are done while a loan is left out', async () => {
    const boat = { billId: 'boat', name: 'Boat loan', monthlyCents: 21_000, isLoan: true }
    await openDebts({ horizon: without(), plans: { ...debtPlans([]), leftOut: [boat] } })
    expect(heading()).toHaveTextContent('No card to pay down')
    expect(why()).toHaveTextContent('This leaves out what’s left on Boat loan.')
  })

  it('leaves a cheap loan to its schedule', async () => {
    await openDebts({ horizon: without(), plans: debtPlans([CAR]) })
    expect(heading()).toHaveTextContent('Nothing you owe is worth rushing')
    expect(why()).toHaveTextContent('charges under 6%')
    expect(gone()).toHaveTextContent('$9,000 at 4.9%')
    expect(gone()).toHaveTextContent('on its own schedule')
  })

  it('shows the minimums’ dates before there is a plan, and what is missing', async () => {
    const missing = [{ id: 'store', name: 'Store card', missing: ['aprPercent'] }]
    await openDebts({
      horizon: { ...slowHorizon(), ahead: null },
      plans: debtPlans([CAR], 0, missing as DebtPlans['needsDetails']),
    })
    expect(heading()).toHaveTextContent('You owe $9,000')
    expect(gone()).toHaveTextContent('Store cardAdd its rate and payment below to see its date.')
  })
})

describe('the rest of the page', () => {
  it('keeps the cards the current page has, less the one the drawing replaces', async () => {
    const horizon = slowHorizon()
    planServer({
      get_horizon: () => horizon,
      plan_debt_payoff: () => debtPlans(cardsOf(horizon)),
      get_money_plan: () => moneyPlan(),
    })
    renderSignedIn(<DebtsPage />, { route: '/plan/cards' })
    const cards = await screen.findByRole('region', { name: 'Your debts, up close' })
    expect(await within(cards).findByText('How to pay them')).toBeInTheDocument()
    expect(within(cards).getByText('Cards paid off by')).toBeInTheDocument()
    expect(within(cards).queryByText('When each card is paid off')).toBeNull()
  })

  it('says why when it could not be read', async () => {
    planServer({ get_horizon: failing('Try again.') })
    renderSignedIn(<DebtsPage />, { route: '/plan/cards' })
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Leeway couldn’t work out your debts just now. Try again.',
    )
  })
})

describe('yearly costs with nothing saved', () => {
  it('are named with the month each is paid from, and move the end', async () => {
    const horizon = slowHorizon()
    const { months } = payoffOf(horizon, 0)!
    horizon.ahead!.facts.costs = [
      { name: 'Club dues', amountCents: 90_000, inMonths: 2 },
      { name: 'Too late', amountCents: 90_000, inMonths: 600 },
    ]
    await openDebts({ horizon })
    expect(why()).toHaveTextContent('This date counts $900 for Club dues in May 2026.')
    expect(why()).not.toHaveTextContent('Too late')
    expect(payoffOf(horizon, 0)!.months).toBeGreaterThan(months!)
  })
})

describe('loans paid as bills', () => {
  /** The slow example with a loan that ends in so many months. */
  function withLoan(inMonths: number): Horizon {
    const horizon = slowHorizon()
    horizon.ahead!.facts.endings = [{ name: 'Car loan', monthlyCents: 60_000, inMonths }]
    return horizon
  }

  it('say when one ends on the way and joins in, which brings the end closer', async () => {
    const horizon = withLoan(2)
    await openDebts({ horizon })
    expect(why()).toHaveTextContent('Once Car loan ends in May 2026, its $600 joins in.')
    expect(falling()).toHaveTextContent('+$600 a month')
    expect(payoffOf(horizon, 0)!.months!).toBeLessThan(payoffOf(slowHorizon(), 0)!.months!)
  })

  it('are both marked on the drawing, with words for the ones that have room', async () => {
    const horizon = withLoan(2)
    const { endings } = horizon.ahead!.facts
    endings.push({ name: 'Boat loan', monthlyCents: 10_000, inMonths: 2 })
    await openDebts({ horizon })
    expect(falling().querySelectorAll('circle.hz-due')).toHaveLength(2)
    expect(falling()).toHaveTextContent('+$600 a month')
    expect(falling()).not.toHaveTextContent('+$100 a month')
  })

  it('say nothing of one that ends after the debts are gone', async () => {
    await openDebts({ horizon: withLoan(300) })
    expect(why()).not.toHaveTextContent('Car loan')
  })

  it('are listed, and asked about when no end is known', async () => {
    const loan = bill({ name: 'Car loan', amountCents: 60_000, anchorDate: '2026-04-14' })
    await openDebts({ bills: [loan] })
    const loans = await screen.findByRole('region', { name: 'Loans and leases you pay as bills' })
    expect(loans).toHaveTextContent(
      'When is the last payment on Car loan? Until you say, Leeway plans on you paying its $600 a month for good.',
    )
  })

  it('are listed beside a debt on its own schedule too', async () => {
    const loan = bill({ name: 'Car loan', amountCents: 60_000, anchorDate: '2026-04-14' })
    await openDebts({
      bills: [loan],
      horizon: { ...slowHorizon(), ahead: null },
      plans: debtPlans([CAR]),
    })
    expect(
      await screen.findByRole('region', { name: 'Loans and leases you pay as bills' }),
    ).toBeInTheDocument()
  })
})
