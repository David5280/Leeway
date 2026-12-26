import { describe, expect, it } from 'vitest'
import { lookAhead } from '../../../server/src/domain/horizon/ahead'
import { renderSignedIn } from '../test/fake'
import { exampleHorizon } from '../test/horizon'
import { JustFinished } from './JustFinished'
import type { Horizon } from './outcome'

const CAR = { billId: 'car', name: 'Car loan', monthlyCents: 60_000, lastDueOn: '2026-03-01' }
const BOAT = { ...CAR, billId: 'boat', name: 'Boat loan', monthlyCents: 10_000 }

const said = (horizon: Horizon) =>
  renderSignedIn(<JustFinished horizon={horizon} />).container.textContent

/** The example with its facts or its order changed, and the plan worked out from them. */
function planned(
  facts: Partial<NonNullable<Horizon['ahead']>['facts']>,
  order: string[],
): Horizon['ahead'] {
  const ahead = exampleHorizon().ahead!
  const [changed, choice] = [
    { ...ahead.facts, ...facts },
    { ...ahead.choice, order },
  ]
  return { facts: changed, choice, plan: lookAhead(changed, choice), usual: null }
}

describe('a loan that just had its last payment', () => {
  it('says what is free again, where the plan sends it, and how much sooner all is done', () => {
    expect(said(exampleHorizon({ finished: [CAR] }))).toMatch(
      /^Car loan is done, so \$600 a month is yours again\. Your plan sends it to your debts first, and your whole list is done \d+ months sooner\.$/,
    )
  })

  it('adds up more than one, and names the goal it goes to once the debts are paid', () => {
    const ahead = planned({ debts: [] }, ['cards', 'trip', 'fund', 'roof'])
    expect(said(exampleHorizon({ finished: [CAR, BOAT], ahead }))).toMatch(
      /^Car loan and Boat loan are done, so \$700 a month is yours again\. Your plan sends it to Lake trip first/,
    )
  })

  it('leaves the months out when they are the same, or the list was never done', () => {
    const tiny = { ...CAR, monthlyCents: 1 }
    expect(said(exampleHorizon({ finished: [tiny] }))).toMatch(/to your debts first\.$/)
    const all = { ...CAR, monthlyCents: exampleHorizon().ahead!.facts.monthlyCents }
    expect(said(exampleHorizon({ finished: [all] }))).toMatch(/to your debts first\.$/)
  })

  it('is theirs to invest or enjoy with nothing left on the list', () => {
    const ahead = planned({ debts: [], goals: [] }, ['cards'])
    expect(said(exampleHorizon({ finished: [CAR], ahead }))).toMatch(
      /Your list is done, so invest it or enjoy it\.$/,
    )
  })

  it('says only what is free without a plan, and nothing when none finished', () => {
    expect(said(exampleHorizon({ finished: [CAR], ahead: null }))).toBe(
      'Car loan is done, so $600 a month is yours again. ',
    )
    expect(said(exampleHorizon())).toBe('')
  })
})
