import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { RetirementInput } from '../../../../server/src/domain/retirement/plan'
import { fakeServer, renderSignedIn } from '../../test/fake'
import { exampleHorizon, usualLeaving } from '../../test/horizon'
import { retirementOf } from '../../test/planning'
import { pension } from '../../test/profile'
import type { Horizon } from '../outcome'
import { Raise } from './Raise'

const SAVED: Partial<RetirementInput> = {
  ...{ retirementCents: 20_000_000, usualMonthlySpendingCents: 420_000 },
  ...{ foundMonthlyContributionCents: 100_000, pensions: [], paystubKnown: true },
}

type Plan = NonNullable<Horizon['ahead']>

function show({
  fields = {},
  birthYear = 1986,
  usualCents = 40_000,
  change = (ahead) => ahead,
}: {
  fields?: Partial<RetirementInput>
  birthYear?: number | null
  usualCents?: number | null
  change?: (ahead: Plan) => Plan
} = {}) {
  const horizon = exampleHorizon()
  const usual = usualCents === null ? null : usualLeaving(usualCents)
  const server = fakeServer({
    project_retirement: () => retirementOf({ ...SAVED, ...fields }, { birthYear }),
  })
  renderSignedIn(<Raise today={horizon.today} ahead={change({ ...horizon.ahead!, usual })} />)
  return server
}

const region = () => screen.findByRole('region', { name: 'If you get a raise' })
const amount = () => screen.getByRole('textbox', { name: 'More in each month’s pay, after tax' })
const said = () => screen.getByRole('status')
const live = (cents: number) =>
  fireEvent.change(screen.getByRole('slider'), { target: { value: String(cents) } })
const lines = () => within(screen.getAllByRole('list')[0]!).getAllByRole('listitem')
const names = () => lines().map((line) => line.firstElementChild!.textContent)

async function type(text: string) {
  await userEvent.clear(amount())
  if (text) await userEvent.type(amount(), text)
}

describe('Raise', () => {
  it('starts from an example with half of it lived on, beside no raise, all and none', async () => {
    show()
    await region()
    expect(names()).toEqual(['No raise', 'Live on all of it', 'Live on $150', 'Keep all of it'])
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', '$150 lived on, $150 kept')
    expect(lines()[0]).toHaveTextContent(
      /^No raise\d+% covered\$[\d,]+ of \$4,200 a month at 65\. Debt gone in \w+ \d{4}\. Work a choice at \d+$/,
    )
  })

  it('says what keeping all of it covers, and when the debt is gone', async () => {
    show()
    await region()
    await type('800')
    live(0)
    expect(names()).toEqual(['No raise', 'Live on all of it', 'Keep all of it'])
    expect(said()).toHaveTextContent(
      /^At 65, \d+% of what you live on could be covered without working, against \d+% with no raise\. Your debt is gone in \w+ \d{4}, (a month|\d+ months) sooner\.$/,
    )
  })

  it('is plain that living on all of it leaves them further behind than no raise', async () => {
    show()
    await region()
    await type('800')
    live(80_000)
    expect(said()).toHaveTextContent(/with no raise\.$/)
    expect(said()).not.toHaveTextContent('sooner')
    expect(
      screen.getByText(/Living on all of it leaves you further behind than no raise/),
    ).toHaveTextContent(
      'An estimate at your usual pace, in today’s dollars, not counting Social Security.',
    )
  })

  it('never lives on more than there is, and moves by the dollar in a small raise', async () => {
    show()
    await region()
    live(30_000)
    await type('50')
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', '$50 lived on, $0 kept')
    expect(screen.getByRole('slider')).toHaveAttribute('step', '100')
  })

  it('draws nothing until there is an amount', async () => {
    show()
    await region()
    await type('')
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.queryByRole('list')).toBeNull()
  })

  it('leaves debt out once none is owed', async () => {
    show({
      change: (ahead) => ({ ...ahead, facts: { ...ahead.facts, debts: [] } }),
    })
    const there = await region()
    expect(there).not.toHaveTextContent(/debt is gone|Debt gone/)
  })

  it('says so when a debt never ends at this pace, and leaves out an age not in sight', async () => {
    show({
      usualCents: -100_000,
      fields: { retirementCents: 0, foundMonthlyContributionCents: 0 },
    })
    await region()
    expect(said()).not.toHaveTextContent('Your debt')
    expect(lines()[0]).toHaveTextContent(/at 65\. Debt never gone at this pace$/)
  })

  it('says what it rests on: the budgets with no usual month, and a pension left as it is', async () => {
    const paid = pension({ statementBenefitMonthlyCents: 150_000, benefitAge: 60 })
    show({ usualCents: null, fields: { pensions: [paid] } })
    expect(await region()).toHaveTextContent(
      'An estimate on your budgets, in today’s dollars, not counting Social Security, or what a raise adds to your pension.',
    )
  })

  it('asks for what is missing, where it is given', async () => {
    show({ birthYear: null })
    expect(await region()).toHaveTextContent('once it knows when you were born')
    expect(screen.getByRole('link')).toHaveAttribute('href', '/wealth/retirement')
  })

  it('is not there until the retirement facts are', async () => {
    const { today, ahead } = exampleHorizon()
    const server = fakeServer({ project_retirement: () => new Promise(() => {}) })
    renderSignedIn(<Raise today={today} ahead={ahead!} />)
    await waitFor(() => expect(server.actions('project_retirement')).toHaveLength(1))
    expect(screen.queryByRole('region')).toBeNull()
  })
})
