import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { RetirementInput } from '../../../../server/src/domain/retirement/plan'
import type { RetirementPatch } from '../../../../server/src/domain/retirement/assumptions'
import { failing, renderSignedIn, type Handlers } from '../../test/fake'
import { exampleHorizon } from '../../test/horizon'
import { bill, planServer, retirementOf } from '../../test/planning'
import { pension } from '../../test/profile'
import { lastWords, RetirementPage } from './RetirementPage'

const SAVED: Partial<RetirementInput> = {
  retirementCents: 20_000_000,
  usualMonthlySpendingCents: 420_000,
  foundMonthlyContributionCents: 100_000,
  pensions: [],
  paystubKnown: true,
}

async function openRetirement(
  fields: Partial<RetirementInput> = {},
  assumptions: RetirementPatch = {},
  handlers: Handlers = {},
) {
  const view = retirementOf({ ...SAVED, ...fields }, { birthYear: 1986, ...assumptions })
  const server = planServer({
    project_retirement: () => view,
    // No plan yet, so what is lived without goes straight to savings.
    get_horizon: () => exampleHorizon({ ahead: null, later: null }),
    ...handlers,
  })
  renderSignedIn(<RetirementPage />, { route: '/wealth/retirement' })
  const heading = await screen.findByRole('heading', { level: 1 })
  return { server, heading }
}

const why = () => document.querySelector('.hz-why')!
const readout = () => screen.getByRole('region', { name: 'Where things stand' })
const covers = () => screen.getByRole('region', { name: 'When it covers your life' })
const lasts = () => screen.getByRole('region', { name: 'How long it lasts' })
const tryAge = (years: number) =>
  fireEvent.change(screen.getByRole('slider', { name: 'The age you stop working' }), {
    target: { value: String(years) },
  })
const spendLess = (cents: number) =>
  fireEvent.change(screen.getByRole('slider', { name: /^Spend/ }), {
    target: { value: String(cents) },
  })
const ageIn = (text: string | null) => Number(/at about (\d+)/.exec(text ?? '')![1])

describe('the answer', () => {
  it('says about when work could be a choice, what it covers and how far markets move it', async () => {
    const { heading } = await openRetirement()
    expect(heading).toHaveTextContent(/^Work could be a choice at about \d\d$/)
    expect(why()).toHaveTextContent('your savings could pay the $4,200 a month you live on now.')
    expect(why()).toHaveTextContent(
      /Strong markets could make it \d\d, and slow ones (\d\d|later than 85)\./,
    )
    expect(why()).toHaveTextContent('Social Security isn’t counted')
    expect(readout()).toHaveTextContent(`Stopping at ${ageIn(heading.textContent)}`)
    expect(readout()).toHaveTextContent('It would cover all of what you live on.')
  })

  it('counts a pension, and an income the owner chose', async () => {
    const paid = pension({ statementBenefitMonthlyCents: 150_000, benefitAge: 60 })
    await openRetirement({ pensions: [paid] }, { targetMonthlyIncomeCents: 380_000 })
    expect(why()).toHaveTextContent(
      'your savings and pension could pay the $3,800 a month you want',
    )
    expect(covers()).toHaveTextContent('From your pension')
  })

  it('names what it cannot see that would bring it closer', async () => {
    await openRetirement({ paystubKnown: false })
    expect(why()).toHaveTextContent('anything your job takes from your pay aren’t counted')
  })

  it('asks for a pension’s benefit the same way', async () => {
    await openRetirement({ pensions: [pension()] })
    expect(why()).toHaveTextContent('Social Security and your pension aren’t counted yet')
  })

  it('says so when it already is one', async () => {
    const { heading } = await openRetirement({ retirementCents: 900_000_000 })
    expect(heading).toHaveTextContent('Work could be a choice already')
    // Every case agrees, so there is no range to give.
    expect(why()).not.toHaveTextContent('Strong markets')
  })

  it('still answers someone past the oldest age looked at', async () => {
    const { heading } = await openRetirement({}, { birthYear: 1936 })
    expect(heading).toHaveTextContent('At 90, you could have about')
    expect(readout()).toHaveTextContent('Stopping at 90')
  })

  it('gives what savings could pay, and no verdict, when no age is in sight', async () => {
    const { heading } = await openRetirement({
      retirementCents: 100_000,
      foundMonthlyContributionCents: null,
    })
    expect(heading).toHaveTextContent('At 65, you could have about $10 a month')
    expect(why()).toHaveTextContent('You live on $4,200.')
    expect(why()).not.toHaveTextContent('strong markets')
    expect(why()).toHaveTextContent('would add to it.')
    expect(readout()).toHaveTextContent('Stopping at 65')
  })

  it('says when only strong markets would do it, and asks for what it cannot see', async () => {
    await openRetirement({
      retirementCents: 12_000_000,
      foundMonthlyContributionCents: 20_000,
      paystubKnown: false,
    })
    expect(why()).toHaveTextContent(
      /With strong markets, savings alone could cover it at \d\d\. Social Security and anything your job/,
    )
    const ask = screen.getByRole('link', { name: 'Add your pension or paystub' })
    const cards = screen.getByRole('region', { name: 'What it rests on' })
    expect(ask).toHaveAttribute('href', `#${cards.id}`)
  })

  it('asks for nothing once it can see it all', async () => {
    await openRetirement()
    expect(screen.queryByRole('link', { name: 'Add your pension or paystub' })).toBeNull()
  })

  it('asks what to live on when nothing says', async () => {
    await openRetirement({ usualMonthlySpendingCents: null })
    expect(why()).toHaveTextContent('Say what you want to live on')
    expect(screen.queryByRole('region', { name: 'How long it lasts' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'What if you lived on less?' })).toBeNull()
  })
})

describe('trying another age', () => {
  it('says what stopping early would cover, and when a pension joins', async () => {
    const paid = pension({ statementBenefitMonthlyCents: 150_000, benefitAge: 60 })
    await openRetirement({ pensions: [paid] })
    tryAge(10)
    expect(readout()).toHaveTextContent('Stopping at 50')
    expect(readout()).toHaveTextContent(/It would cover \d+% of what you live on\./)
    expect(readout()).toHaveTextContent('Your pension joins at 60.')
    expect(lasts()).toHaveTextContent(/your savings are gone by \d\d, or by \d\d in slow markets\./)
  })

  it('goes back to the answer, and keeps an age only when asked to', async () => {
    const { server, heading } = await openRetirement()
    const answer = ageIn(heading.textContent)
    tryAge(20)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Plan to stop at 60' }))
    await waitFor(() =>
      expect(server.actions('update_settings')).toEqual([{ retirement: { retirementAge: 60 } }]),
    )
    await user.click(screen.getByRole('button', { name: `Back to ${answer}` }))
    expect(readout()).toHaveTextContent(`Stopping at ${answer}`)
    expect(screen.queryByRole('button', { name: /^Back to/ })).toBeNull()
  })

  it('says when the age is the plan already', async () => {
    await openRetirement()
    tryAge(25)
    expect(screen.getByText('Your plan is to stop at 65.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Plan to stop/ })).toBeNull()
  })
})

describe('living on less', () => {
  it('brings the age closer twice over, and both pictures follow', async () => {
    const { heading } = await openRetirement()
    const before = ageIn(heading.textContent)
    spendLess(50_000)
    const after = ageIn(heading.textContent)
    expect(after).toBeLessThan(before)
    const less = screen.getByRole('region', { name: 'What if you lived on less?' })
    expect(less).toHaveTextContent(`at about ${after}, ${before - after} years sooner.`)
    expect(less).toHaveTextContent('It counts twice')
    expect(why()).toHaveTextContent('$3,700 a month')
    expect(readout()).toHaveTextContent(`Stopping at ${after}`)
  })

  it('has a few amounts already tried, each with what it leads to', async () => {
    const { heading } = await openRetirement()
    const tries = screen.getByRole('list', { name: 'What living on less would do' })
    const press = within(tries).getByRole('button', { name: /^\$500 less/ })
    const age = /Work a choice at (\d\d)/.exec(press.textContent!)![1]
    await userEvent.click(press)
    expect(press).toHaveAttribute('aria-pressed', 'true')
    expect(heading).toHaveTextContent(`Work could be a choice at about ${age}`)
    await userEvent.click(press)
    expect(press).toHaveAttribute('aria-pressed', 'false')
  })

  it('tries what the planned age would pay while no age is in sight', async () => {
    await openRetirement({ retirementCents: 100_000, foundMonthlyContributionCents: null })
    expect(screen.getByRole('button', { name: /^\$250 less/ })).toHaveTextContent(
      /About \$\d+ a month at 65/,
    )
  })

  it('says a small amount still helps', async () => {
    await openRetirement()
    spendLess(2_500)
    expect(screen.getByText(/by less than a year\./)).toBeInTheDocument()
  })

  it('leaves an income the owner chose as it is', async () => {
    await openRetirement({}, { targetMonthlyIncomeCents: 400_000 })
    spendLess(50_000)
    expect(why()).toHaveTextContent('$4,000 a month you want')
    expect(screen.getByText(/Your plan puts it to your cards and goals first/)).toBeInTheDocument()
  })

  it('can bring an age into sight, and says when it does not', async () => {
    const { heading } = await openRetirement({
      retirementCents: 1_000_000,
      foundMonthlyContributionCents: null,
    })
    spendLess(2_500)
    expect(screen.getByText(/That alone doesn’t change the age yet\./)).toBeInTheDocument()
    spendLess(150_000)
    expect(screen.getByText(/That could make work a choice at about/)).toBeInTheDocument()
    expect(heading).toHaveTextContent('Work could be a choice at about')
  })

  it('puts the money to the cards and goals first when there is a plan', async () => {
    const { heading } = await openRetirement({}, {}, { get_horizon: () => exampleHorizon() })
    const before = ageIn(heading.textContent)
    spendLess(50_000)
    expect(ageIn(heading.textContent)).toBeLessThan(before)
  })
})

describe('what it rests on, and when something is missing', () => {
  it('holds the pensions, the paystub and the assumptions', async () => {
    await openRetirement()
    const cards = screen.getByRole('region', { name: 'What it rests on' })
    for (const name of ['Pensions', 'Your assumptions']) {
      expect(within(cards).getByRole('region', { name })).toBeInTheDocument()
    }
  })

  it('asks for a birth year', async () => {
    const { heading } = await openRetirement({}, { birthYear: null })
    expect(heading).toHaveTextContent('When could work be a choice?')
    expect(screen.getByRole('textbox', { name: /birth|born/i })).toBeInTheDocument()
  })

  it('still answers when the plan’s free money cannot be read', async () => {
    const { heading } = await openRetirement({}, {}, { get_horizon: failing('Try again.') })
    expect(heading).toHaveTextContent('Work could be a choice at about')
  })

  it('says when it cannot look ahead', async () => {
    planServer({ project_retirement: failing('Try again.'), get_horizon: () => exampleHorizon() })
    renderSignedIn(<RetirementPage />, { route: '/wealth/retirement' })
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Leeway couldn’t look ahead just now. Try again.',
    )
  })
})

describe('lastWords', () => {
  it('says how long savings last in each case', () => {
    expect(lastWords({ low: null, mid: null, high: null })).toContain('even in slow markets')
    expect(lastWords({ low: 84, mid: null, high: null })).toContain('gone by 84')
    expect(lastWords({ low: 70, mid: 76, high: 81 })).toBe(
      'your savings are gone by 76, or by 70 in slow markets.',
    )
  })
})

describe('loans that end', () => {
  /** Paid off in three years, held in the $4,200 lived on. */
  const CAR = {
    billId: 'car',
    name: 'Car loan',
    monthlyCents: 60_000,
    lastDueOn: '2029-11-14',
    inMonths: 36,
    inSpending: true,
  }
  const listBills = (...bills: ReturnType<typeof bill>[]) => ({
    list_bills: () => ({ bills, ended: [], monthlyCents: 0, subscriptionsMonthlyCents: 0 }),
  })
  const loans = () => screen.findByRole('region', { name: 'Loans and leases that end' })
  const needLine = () => covers().querySelector('.hz-average-line')!.getAttribute('d')!
  /** The heights the line of what is lived on is drawn at. */
  const heights = () =>
    new Set([...needLine().matchAll(/[ ,]([\d.]+)(?=[A-Z]|$)/g)].map(([, y]) => y))

  it('say what is lived on once they are paid off', async () => {
    const { heading } = await openRetirement({ endings: [CAR] })
    expect(why()).toHaveTextContent(
      'could pay the $3,600 a month you’d live on by then, with Car loan paid off.',
    )
    expect(readout()).toHaveTextContent('You’d live on$3,600')
    expect(lasts()).toHaveTextContent('Living on $3,600 a month')
    const before = ageIn(heading.textContent)
    tryAge(1)
    expect(readout()).toHaveTextContent('You live on$4,200')
    expect(before).toBeGreaterThan(43)
  })

  it('step the line down in the year they end', async () => {
    await openRetirement({ endings: [CAR] })
    expect(heights().size).toBe(2)
  })

  it('leave it level when nothing ends', async () => {
    await openRetirement()
    expect(heights().size).toBe(1)
  })

  it('say what it falls to while no age is in sight', async () => {
    const little = { retirementCents: 1_000_000, foundMonthlyContributionCents: null }
    const boat = { ...CAR, billId: 'boat', name: 'Boat loan', monthlyCents: 20_000 }
    await openRetirement({ ...little, endings: [CAR, boat] })
    expect(why()).toHaveTextContent(
      'You live on $4,200. That falls to $3,400 once Car loan and Boat loan are paid off.',
    )
  })

  it('are listed with what each gives back and when, one that ends or reads like a loan', async () => {
    const known = bill({
      name: 'Car loan',
      amountCents: 60_000,
      anchorDate: '2026-12-14',
      lastDueOn: '2029-11-14',
    })
    const rent = bill({ name: 'Rent', amountCents: 150_000, anchorDate: '2026-12-01' })
    await openRetirement({}, {}, listBills(known, rent))
    const items = within(await loans()).getAllByRole('listitem')
    expect(items).toHaveLength(1)
    expect(items[0]).toHaveTextContent(
      'Car loan gives back $600 a month after Nov 2029, 36 payments from now.',
    )
    expect(within(items[0]!).getByRole('link', { name: 'Change it' })).toHaveAttribute(
      'href',
      '/spending/bills?bill=bill-car%20loan'.replace('%20', '+'),
    )
  })

  it('say what a lease gives back is only the owner’s without another one', async () => {
    const lease = bill({
      name: 'Truck lease',
      amountCents: 30_000,
      anchorDate: '2026-12-14',
      lastDueOn: '2027-11-14',
    })
    await openRetirement({}, {}, listBills(lease))
    expect(await loans()).toHaveTextContent(
      'Truck lease gives back $300 a month after Nov 2027, 12 payments from now, unless you buy it or lease again.',
    )
  })

  it('are asked about while Leeway takes them as going on for life, and kept', async () => {
    const boat = bill({ name: 'Boat financing', amountCents: 20_000, anchorDate: '2026-12-14' })
    const handlers = { ...listBills(boat), update_bill: () => boat }
    const { server } = await openRetirement({}, {}, handlers)
    const user = userEvent.setup()
    const save = within(await loans()).getByRole('button', { name: 'Save' })
    expect(save).toBeDisabled()
    await user.type(
      within(await loans()).getByLabelText(/last payment on Boat financing/),
      '2028-03-14',
    )
    await user.click(save)
    await waitFor(() =>
      expect(server.actions('update_bill')).toEqual([{ id: boat.id, lastDueOn: '2028-03-14' }]),
    )
  })

  it('are left out when there are none', async () => {
    const { server } = await openRetirement({}, {}, listBills())
    await waitFor(() => expect(server.actions('list_bills')).toHaveLength(1))
    expect(screen.queryByRole('region', { name: 'Loans and leases that end' })).toBeNull()
  })
})

describe('where it leads', () => {
  const leads = () => screen.getByRole('region', { name: 'Where it leads' })

  it('says it in a sentence that a slider for putting in more moves', async () => {
    await openRetirement()
    expect(leads()).toHaveTextContent(/At 65 your savings could be about \$[\d,]+\./)
    expect(leads()).toHaveTextContent('That is with $1,000 a month going in.')
    fireEvent.change(within(leads()).getByRole('slider'), { target: { value: '20000' } })
    expect(leads()).toHaveTextContent(
      /That is with \$1,200 a month going in\. The extra adds about \$[\d,]+\./,
    )
  })

  it('draws what would add the most by then on one scale', async () => {
    await openRetirement({}, {}, { get_horizon: () => exampleHorizon() })
    const rows = within(leads()).getAllByRole('listitem')
    expect(rows).toHaveLength(3)
    expect(rows[0]!.querySelector<HTMLElement>('.hz-bar')!.style.width).toBe('100%')
  })

  it('is not there once the age has come', async () => {
    await openRetirement({}, { birthYear: 1955 })
    expect(screen.queryByRole('region', { name: 'Where it leads' })).toBeNull()
  })
})
