import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { moveDebt } from '../../../../server/src/domain/horizon/moveDebt'
import { formatMoney } from '../../lib/money'
import { fakeServer, renderSignedIn, settings } from '../../test/fake'
import { exampleHorizon } from '../../test/horizon'
import { CheaperRate } from './CheaperRate'
import { EXAMPLES, offerOf } from './offer'

const HORIZON = exampleHorizon()
const { facts, choice } = HORIZON.ahead!
const whole = (cents: number) => formatMoney(cents, settings)

function show(horizon: ReturnType<typeof exampleHorizon>) {
  fakeServer({})
  renderSignedIn(<CheaperRate horizon={horizon} />)
}

const section = () => screen.getByRole('region', { name: 'What a lower rate would save' })
const sides = () => {
  const [, side] = within(section()).getAllByRole('list')
  return within(side!).getAllByRole('listitem')
}

describe('offerOf', () => {
  it('reads what is typed, and a rate that stays when no months are', () => {
    const typed = { rate: '12,5%', months: '', fee: '' }
    expect(offerOf(typed)).toEqual({ aprBps: 1_250, months: null, feeBps: 0 })
    expect(EXAMPLES.every((example) => offerOf(example) !== null)).toBe(true)
  })

  it.each([
    { rate: '', months: '15', fee: '3' },
    { rate: '101', months: '15', fee: '3' },
    { rate: '-1', months: '15', fee: '3' },
    { rate: 'none', months: '15', fee: '3' },
    { rate: '0', months: '1.5', fee: '3' },
    { rate: '0', months: '0', fee: '3' },
    { rate: '0', months: '15', fee: 'free' },
  ])('refuses $rate% for $months months at a fee of $fee', (typed) => {
    expect(offerOf(typed)).toBeNull()
  })
})

describe('What a lower rate would save', () => {
  it('sets staying beside moving, paying the same each month', async () => {
    show(HORIZON)
    const free = moveDebt(facts, choice, offerOf(EXAMPLES[0]!)!)!
    const [stay, move] = sides()
    expect(stay).toHaveTextContent(`Stay as you are${whole(free.stay.costCents)}`)
    expect(move).toHaveTextContent(`Move it${whole(free.move.costCents)}`)
    expect(move).toHaveTextContent(`${whole(free.move.feeCents)} of it the fee`)
    expect(section()).toHaveTextContent('You need to qualify')

    await userEvent.click(screen.getByRole('button', { name: /A loan at 12%/ }))
    const loan = moveDebt(facts, choice, offerOf(EXAMPLES[2]!)!)!
    expect(sides()[1]).toHaveTextContent(`Move it${whole(loan.move.costCents)}`)
    expect(sides()[1]).not.toHaveTextContent('fee')
  })

  it('takes an offer typed over the example, and says when it is no good', async () => {
    show(HORIZON)
    const rate = screen.getByLabelText('Rate %')
    await userEvent.clear(rate)
    expect(section()).toHaveTextContent('Type a rate and a fee from 0 to 100')
    await userEvent.type(rate, '40')
    expect(section()).toHaveTextContent('This one costs more than it saves')
    const pressed = screen.getAllByRole('button', { pressed: false })
    expect(pressed).toHaveLength(EXAMPLES.length)
  })

  it('says when an offer would never be paid off', async () => {
    const slow = { ...facts, monthlyCents: 0, minimumsOnly: true }
    const horizon = { ...HORIZON, ahead: { ...HORIZON.ahead!, facts: slow } }
    show(horizon)
    await userEvent.clear(screen.getByLabelText('For months'))
    await userEvent.clear(screen.getByLabelText('Rate %'))
    await userEvent.type(screen.getByLabelText('Rate %'), '99')
    expect(sides()[1]).toHaveTextContent('Never paid off')
    expect(screen.getByRole('button', { name: /A loan at 12%/ })).toBeInTheDocument()
  })

  it('stays away without a plan, or when there is little interest to save', () => {
    const today = { ...choice, toCardsCents: 700_000 }
    const cleared = { ...HORIZON, ahead: { ...HORIZON.ahead!, choice: today } }
    for (const horizon of [exampleHorizon({ ahead: null }), cleared]) {
      show(horizon)
      expect(screen.queryByRole('region')).toBeNull()
    }
  })
})
