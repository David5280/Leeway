import { describe, expect, it } from 'vitest'
import { DAY_MS } from '../../../../server/src/lib/time'
import { inboxItem } from '../../test/notifications'
import { comingBack, lowBeforePayday, type AlertKind } from './comingBack'

const NOW = Date.UTC(2026, 11, 26)
const cameBack = (kind: AlertKind, daysAgo: number) =>
  inboxItem({
    id: `${kind}-${daysAgo}`,
    title: kind,
    kind,
    createdAt: new Date(NOW - daysAgo * DAY_MS),
  })

describe('comingBack', () => {
  it('puts the kind that came most first, then the latest, each time along the days covered', () => {
    const items = [
      cameBack('payday', 1),
      cameBack('low_balance', 15),
      cameBack('bill_due', 20),
      cameBack('low_balance', 60),
    ]
    expect(comingBack(items, NOW)).toEqual({
      days: 60,
      lines: [
        { kind: 'low_balance', times: [0.75, 0] },
        { kind: 'payday', times: [1 - 1 / 60] },
        { kind: 'bill_due', times: [1 - 20 / 60] },
      ],
    })
  })

  it('covers a month at least, and never runs past today', () => {
    // A server's clock a little ahead of this one still counts as now.
    const back = comingBack([cameBack('payday', 3), cameBack('payday', -1)], NOW)
    expect(back).toEqual({ days: 30, lines: [{ kind: 'payday', times: [1, 0.9] }] })
  })
})

describe('lowBeforePayday', () => {
  const paydays = [0, 14, 28, 42].map((ago) => cameBack('payday', ago))
  const lows = (...ago: number[]) =>
    lowBeforePayday(comingBack([...paydays, ...ago.map((d) => cameBack('low_balance', d))], NOW))

  it('sees a balance that keeps running low in the days before payday', () => {
    expect(lows(2, 16, 30)).toBe(true)
    expect(lows(2, 16, 22, 30)).toBe(true)
  })

  it('says nothing of a few times, or of ones spread out', () => {
    expect(lows(2, 16)).toBe(false)
    expect(lows(2, 9, 22, 36)).toBe(false)
  })

  it('leaves out a time no payday has come after yet', () => {
    const items = [
      ...paydays.slice(1),
      ...[1, 2, 16, 30, 44].map((ago) => cameBack('low_balance', ago)),
    ]
    expect(lowBeforePayday(comingBack(items, NOW))).toBe(true)
    expect(lowBeforePayday(comingBack(items.slice(0, 5), NOW))).toBe(false)
  })
})
