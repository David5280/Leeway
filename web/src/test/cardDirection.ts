// Card direction as get_card_direction returns it, for the tests that show it:
// three paychecks that put $500 more on the cards than they paid.

import type { CardDirection } from '../pages/plan/cards/directionText'

export function cardDirection(fields: Partial<CardDirection> = {}): CardDirection {
  return {
    owedCents: 400_000,
    startedCents: 350_000,
    changeCents: 50_000,
    periods: [
      {
        start: '2026-10-16',
        end: '2026-10-30',
        current: false,
        chargedCents: 100_000,
        paidCents: 0,
      },
      {
        start: '2026-10-30',
        end: '2026-11-13',
        current: false,
        chargedCents: 50_000,
        paidCents: 130_000,
      },
      {
        start: '2026-11-13',
        end: '2026-11-27',
        current: true,
        chargedCents: 30_000,
        paidCents: 0,
      },
    ],
    room: {
      next: false,
      payday: '2026-11-13',
      until: '2026-11-27',
      paysCents: 90_000,
      chargedCents: 30_000,
      interestCents: 2_500,
      roomCents: 57_500,
    },
    ...fields,
  }
}
