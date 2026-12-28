import { describe, expect, it } from 'vitest'
import { renderSignedIn } from '../test/fake'
import { exampleHorizon } from '../test/horizon'
import { Moved } from './Moved'
import { AS_PLANNED, outcomeOf, type Ahead } from './outcome'

const horizon = exampleHorizon()

/** The words for a plan that costs $100 of interest, set against another way. */
function words(now: Partial<Ahead>, planned: Partial<Ahead> = {}) {
  const outcome = outcomeOf(horizon, AS_PLANNED)
  const plan = { ...outcome.ahead!.planned, interestCents: 10_000, doneIn: { cards: 6, trip: 9 } }
  const ahead = {
    order: [],
    planned: { ...plan, ...planned },
    now: { ...plan, ...now },
    usual: null,
    swing: null,
  }
  const page = renderSignedIn(<Moved horizon={horizon} outcome={{ ...outcome, ahead }} />)
  return page.container.textContent
}

describe('Moved', () => {
  it.each([
    [{}, 'It costs no extra interest.'],
    [{ interestCents: 10_099 }, 'It costs no extra interest.'],
    [{ interestCents: 15_000 }, 'That adds $50 of interest, with your debt paid off in Sep 2026.'],
    [
      { interestCents: 2_000, doneIn: { cards: 0, trip: 8 } },
      'That saves $80 of interest, with your debt paid off today. Your whole list is done a month sooner.',
    ],
    [
      { doneIn: { cards: 6, trip: 12 } },
      'It costs no extra interest. Your whole list is done 3 months later.',
    ],
    [
      { doneIn: { cards: 6, trip: null } },
      'It costs no extra interest. Your whole list is then never done.',
    ],
    [{ doneIn: { cards: null, trip: null } }, 'At this pace your debt is never paid off.'],
  ])('says what changes', (now, expected) => {
    expect(words(now)).toBe(expected)
  })

  it('says nothing of a list that was never in sight', () => {
    expect(words({}, { doneIn: { cards: 6, trip: null } })).toBe('It costs no extra interest.')
  })
})
