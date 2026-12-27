// The picture's math: scales, layers, marks and the fan to retirement.

import { describe, expect, it } from 'vitest'
import { CARDS } from '../../../../server/src/domain/horizon/ahead'
import { exampleHorizon, shortPaycheckHorizon } from '../../test/horizon'
import { AS_PLANNED, outcomeOf } from '../outcome'
import {
  entryName,
  goalMarks,
  monthsShown,
  orderDroppedAt,
  placedMarks,
  type GoalMark,
} from './goalMarks'
import { laterFan, pointAlong, usualMiddle } from './later'
import {
  drawnStretches,
  heldAt,
  layerAreas,
  layersAt,
  owedOnDay,
  startsWith,
  stretchOn,
} from './layers'
import { areaPath, labelEvery, linePath, moneyScale, place, shortened, REACH } from './scale'
import { dueMarks, weeksAcross } from './SixWeeks'
import { keyAmount, snapped, type CardsHandle } from './TodayStack'

const horizon = exampleHorizon()
const outcome = outcomeOf(horizon, AS_PLANNED)
const stretches = drawnStretches(horizon, outcome)

describe('labelEvery', () => {
  it('goes by the narrowest place when they are uneven', () => {
    expect(labelEvery(['Oct', 'Nov', 'Dec'], [0, 15, 75])).toBe(2)
    expect(labelEvery(['Oct', 'Nov', 'Dec'], [0, 60, 75])).toBe(2)
  })

  it('names every place while there is room, and fewer as they narrow', () => {
    const names = ['Oct', 'Nov', 'Dec']
    const apart = (room: number) => labelEvery(names, [0, room, 2 * room])
    expect(apart(30)).toBe(1)
    expect(apart(24)).toBe(2)
    expect(apart(12)).toBe(3)
  })
})

describe('moneyScale', () => {
  it('draws a dollar owed and a dollar held the same size when both fit', () => {
    const scale = moneyScale(100_000, 150_000, true)
    expect(scale.owed).toBe(scale.held)
    expect(scale.owedShrunk).toBe(false)
  })

  it('shrinks what is owed to fit, and says so', () => {
    const scale = moneyScale(100_000, 5_000_000, false)
    expect(scale.owed).toBeLessThan(scale.held)
    expect(scale.owedShrunk).toBe(true)
  })

  it('keeps room for names under the line with nothing owed or held', () => {
    const scale = moneyScale(0, 0, false)
    expect(scale.height - scale.baseline).toBe(34)
  })
})

describe('place and the paths', () => {
  it('never leaves its two ends', () => {
    expect(place(5, 0, 10, 100, 200)).toBe(150)
    expect(place(-5, 0, 10, 100, 200)).toBe(100)
    expect(place(50, 0, 10, 100, 200)).toBe(200)
    expect(place(3, 3, 3, 100, 200)).toBe(100)
  })

  it('joins points to a tenth of a pixel', () => {
    expect(
      linePath([
        [0, 1.234],
        [10, 2],
      ]),
    ).toBe('M0 1.2L10 2')
    expect(areaPath([[0, 1]], [[0, 5]])).toBe('M0 1L0 5Z')
  })
})

describe('drawnStretches', () => {
  it('has today’s card money gone, and leaves out a payment to a card cleared today', () => {
    const names = stretches.flatMap((stretch) => stretch.due.map((item) => item.name))
    expect(names).toEqual(['Internet', 'Rent', 'Old card', 'Internet'])
    expect(stretches[0]).toMatchObject({ paid: false, funCents: 52_000, everydayCents: 80_000 })
    expect(stretches[1]).toMatchObject({
      paid: true,
      startDay: 10,
      funCents: 0,
      spareCents: -15_000,
    })
  })
})

describe('money kept for a later paycheck', () => {
  const drawn = (heldCents?: number) => {
    const helped = shortPaycheckHorizon(heldCents)
    return drawnStretches(helped, outcomeOf(helped, AS_PLANNED))
  }

  it('waits in the paycheck that keeps it, and stands on top of the one it is for', () => {
    const [, before, short] = drawn()
    expect(before).toMatchObject({ spareCents: 100_000, keptCents: 40_000 })
    // On its last day only what is spare and what is kept are left.
    expect(heldAt(layersAt(before!, before!.endDay))).toBe(140_000)
    expect(short).toMatchObject({ spareCents: 0, keptCents: 0, startCents: 290_000 })
    expect(startsWith(short!)).toBe(330_000)
  })

  it('is part of today’s money while this pay period’s plan keeps it', () => {
    const [today, next] = drawn(40_000)
    expect(today!.keptCents).toBe(40_000)
    // It is kept already, so the next paycheck is free of it, and only carries it through.
    expect(next).toMatchObject({ spareCents: 140_000, keptCents: 40_000 })
  })
})

describe('layers', () => {
  it('drops a bill on its day and drains spending money by payday', () => {
    const [first] = stretches
    expect(layersAt(first!, 0)).toEqual({ spare: 0, bills: 8_000, everyday: 80_000, fun: 52_000 })
    expect(heldAt(layersAt(first!, 10))).toBe(0)
  })

  it('draws a step where a bill leaves, and no layer for nothing', () => {
    const areas = layerAreas(stretches[0]!)
    expect(areas.map((area) => area.kind)).toEqual(['bills', 'everyday', 'fun'])
    const bills = areas[0]!.edge.map(({ top, bottom }) => top - bottom)
    expect(bills).toEqual([8_000, 8_000, 0, 0])
  })

  it('finds the stretch a day is in, the last for any day after', () => {
    expect(stretchOn(stretches, 10)).toBe(stretches[1])
    expect(stretchOn(stretches, 999)).toBe(stretches.at(-1))
    expect(stretchOn([], 0)).toBeUndefined()
  })

  it('runs what is owed straight between months, and flat after the last', () => {
    expect(owedOnDay([1000, 400], 0)).toBe(1000)
    expect(owedOnDay([1000, 400], 365.25 / 24)).toBeCloseTo(700)
    expect(owedOnDay([1000, 400], 400)).toBe(400)
    expect(owedOnDay([], 3)).toBe(0)
  })
})

describe('dueMarks', () => {
  const across = weeksAcross(380, false, 38)

  it('names a day only where it does not run into the name before', () => {
    const marks = dueMarks(stretches, across)
    // The old card is due the day after the rent, so only its dot shows.
    expect(marks.map((mark) => mark.name)).toEqual(['Internet', 'Rent', null, 'Internet'])
  })

  it('ends a name at its dot by the right edge', () => {
    expect(dueMarks(stretches, across).at(-1)!.atEdge).toBe(true)
    expect(dueMarks(stretches, across)[0]!.atEdge).toBe(false)
  })

  it('reads a day back from its place', () => {
    expect(across.dayAt(across.x(12))).toBeCloseTo(12)
  })
})

describe('the handle', () => {
  const handle: CardsHandle = {
    cents: 50_000,
    least: 10_000,
    most: 90_000,
    snaps: [60_250],
    onChange: () => {},
  }

  it('lands on an amount worth landing on when close, else on whole dollars', () => {
    expect(snapped(60_900, handle, 100)).toBe(60_250)
    expect(snapped(70_049, handle, 100)).toBe(70_000)
    expect(snapped(999_999, handle, 100)).toBe(90_000)
    expect(snapped(-5, handle, 100)).toBe(10_000)
  })

  it.each([
    ['ArrowUp', 52_500],
    ['ArrowRight', 52_500],
    ['ArrowDown', 47_500],
    ['ArrowLeft', 47_500],
    ['PageUp', 60_000],
    ['PageDown', 40_000],
    ['Home', 10_000],
    ['End', 90_000],
    ['a', null],
  ])('moves with %s', (key, amount) => {
    expect(keyAmount(key, handle)).toBe(amount)
  })
})

describe('goalMarks', () => {
  const marks = goalMarks(horizon, outcome)

  it('puts what is done soonest first', () => {
    expect(marks.map((mark) => mark.name)).toEqual([
      'Debt paid off',
      'Lake trip',
      'Emergency fund',
      'New roof',
    ])
    expect(entryName(horizon, 'gone')).toBe('')
  })

  it('leaves out what is already done, and keeps what never is at the end', () => {
    const doneIn = { [CARDS]: 0, trip: null, fund: 3, roof: 40 }
    const { ahead } = outcome
    const some = { ...outcome, ahead: { ...ahead!, now: { ...ahead!.now, doneIn } } }
    expect(goalMarks(horizon, some).map(({ id }) => id)).toEqual(['fund', 'roof', 'trip'])
  })

  it('shows a year at least, room for what never comes, and ten years at most', () => {
    const at = (month: number | null): GoalMark => ({ id: 'a', name: '', month })
    expect(monthsShown([])).toBe(12)
    expect(monthsShown([at(30)])).toBe(32)
    expect(monthsShown([at(28), at(null)])).toBe(39)
    expect(monthsShown([at(400)])).toBe(120)
  })

  it('drops a goal after everything done before then', () => {
    const order = [CARDS, 'trip', 'fund', 'roof']
    const [cards, trip] = marks
    expect(orderDroppedAt(order, marks, 'roof', cards!.month! - 1)).toEqual([
      'roof',
      CARDS,
      'trip',
      'fund',
    ])
    expect(orderDroppedAt(order, marks, 'roof', trip!.month! + 1)).toEqual([
      CARDS,
      'trip',
      'roof',
      'fund',
    ])
  })
})

describe('placedMarks', () => {
  const at = (id: string, month: number, name = id): GoalMark => ({ id, name, month })
  /** On 360 pixels of 36 months, ten a month. */
  const place36 = (marks: GoalMark[], lanes = 4) =>
    placedMarks(marks, { x: (month) => (month ?? 36) * 10, width: 360, lanes }, () => 'Jun 2027')

  it('stacks markers that would cover each other, and lets the rest share a lane', () => {
    const lanes = place36([at('Trip', 2), at('Fund', 4), at('Roof', 34)]).map(({ lane }) => lane)
    expect(lanes).toEqual([0, 1, 0])
  })

  it('names a marker on the side with more room', () => {
    const [early, late] = place36([at('Trip', 2), at('Roof', 34)])
    expect(early).toMatchObject({ x: 20, left: false, from: 20 - REACH })
    expect(late).toMatchObject({ x: 340, left: true, to: 340 + REACH })
  })

  it('cuts a long name to its room, so nothing runs off the drawing', () => {
    const name = 'Emergency fund for unexpected car repairs'
    for (const mark of [place36([at('a', 9, name)])[0]!, place36([at('a', 20, name)])[0]!]) {
      expect(mark.shown).toMatch(/^Emerg.*…$/)
      expect(mark.from).toBeGreaterThanOrEqual(-REACH)
      expect(mark.to).toBeLessThanOrEqual(360 + REACH)
    }
  })

  it('leaves out a marker with no lane free', () => {
    const crowd = ['a', 'b', 'c'].map((id) => at(id, 5))
    expect(place36(crowd, 2).map(({ id }) => id)).toEqual(['a', 'b'])
  })
})

describe('shortened', () => {
  it('leaves a name that fits, and always keeps a letter', () => {
    expect(shortened('Trip', 100)).toBe('Trip')
    expect(shortened('Lake trip', 45)).toBe('Lake…')
    expect(shortened('Lake trip', 0)).toBe('L…')
  })
})

describe('laterFan', () => {
  const facts = horizon.later!

  it('grows from nothing when the list is done to the band by retirement', () => {
    const fan = laterFan(facts, outcome.ahead!.now)!
    expect(fan[0]).toMatchObject({ low: 0, mid: 0, high: 0 })
    expect(fan.at(-1)).toEqual({ month: facts.monthsToGo, ...facts.addedBand })
    expect(pointAlong(fan, 0)).toBe(fan[0])
    expect(pointAlong(fan, 7)).toBe(fan.at(-1))
  })

  it('has the usual pace beside it on the same months, starting once its own list is done', () => {
    const fan = laterFan(facts, outcome.ahead!.now)!
    const later = { cards: fan[8]!.month }
    const middle = usualMiddle(facts, { monthlyCents: 40_000, ahead: { doneIn: later } }, fan)
    expect(middle.slice(0, 9)).toEqual(Array(9).fill(0))
    expect(middle[9]).toBeGreaterThan(0)
    expect(middle.at(-1)).toBeLessThan(fan.at(-1)!.mid / 2)
  })

  it('has no such stretch when the list outlasts the years, or never ends', () => {
    expect(laterFan(facts, { doneIn: { roof: 600 } })).toBeNull()
    expect(laterFan(facts, { doneIn: { roof: null } })).toBeNull()
  })
})
