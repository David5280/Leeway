// Money in against money out, month by month, and the drill-down behind it.

import { describe, expect, it } from 'vitest'
import { mathSentence } from './drill'
import { flowsDrill } from './drills/flows'
import { month, totalsOf, usualOf } from '../test/months'
import { flowsFrom, flowsHeadline, overspent } from './flows'
import { formatMoney } from './money'

const money = (cents: number) => formatMoney(cents, { currency: 'USD', locale: 'en-US' })

describe('flowsFrom', () => {
  it('has no usual month before there is any data', () => {
    expect(flowsFrom(totalsOf([]))).toEqual({ months: [], usual: null })
    expect(flowsHeadline(flowsFrom(totalsOf([])))).toBeNull()
  })

  it('shows the running month but never judges it', () => {
    const flows = flowsFrom(totalsOf([month('2026-11-01', 300000, 420000, true)]))
    expect(flows.months[0]).toMatchObject({ keptCents: -120000, current: true })
    expect(overspent(flows.months[0]!)).toBe(false)
  })

  it("passes on the server's usual month as it is, never working it out from the bars", () => {
    const usual = usualOf(420000, 300000)
    const flows = flowsFrom(
      totalsOf(
        [
          month('2026-09-01', 900000, 100000),
          month('2026-10-01', 0, 0),
          month('2026-11-01', 0, 50000, true),
        ],
        null,
        usual,
      ),
    )
    expect(flows.usual).toBe(usual)
    expect(flowsHeadline(flows)).toEqual({ cents: 120000, words: 'kept in a usual month' })
    // A gap inside the history stays on the chart.
    expect(flows.months.map((one) => one.start)).toEqual(['2026-09-01', '2026-10-01', '2026-11-01'])
    expect(
      flowsFrom(totalsOf([month('2026-10-01', 0, 0), month('2026-11-01', 0, 0, true)])).months,
    ).toHaveLength(1)
  })

  it('leaves off the month the bank history starts partway through', () => {
    const totals = [
      month('2026-08-01', 0, 0),
      // History from Sep 20: a third of a month of money is not a low month.
      month('2026-09-01', 100000, 20000),
      month('2026-10-01', 300000, 100000),
      month('2026-11-01', 0, 50000, true),
    ]
    const flows = flowsFrom(totalsOf(totals, '2026-09-20'))
    expect(flows.months.map((one) => one.start)).toEqual(['2026-10-01', '2026-11-01'])
    // A history that starts on the first of a month covers it whole.
    expect(flowsFrom(totalsOf(totals, '2026-09-01')).months).toHaveLength(3)
    // A history that starts this month leaves only the running month.
    expect(flowsFrom(totalsOf(totals, '2026-11-05')).months).toHaveLength(1)
  })

  it('reads a month with more out than in as short, and a usual month that runs short', () => {
    const flows = flowsFrom(
      totalsOf(
        [month('2026-09-01', 100000, 150000), month('2026-10-01', 0, 20000)],
        null,
        usualOf(300000, 335000),
      ),
    )
    expect(flows.months.map(overspent)).toEqual([true, true])
    expect(flowsHeadline(flows)).toEqual({ cents: 35000, words: 'more out than in, a usual month' })
  })

  it('keeps refunds that outweigh spending as negative spending', () => {
    const flows = flowsFrom(totalsOf([month('2026-10-01', -5000, -20000)]))
    expect(flows.months[0]).toMatchObject({
      incomeCents: -5000,
      spentCents: -20000,
      keptCents: 15000,
    })
  })

  it('counts unfiled deposits as money in beside filed income', () => {
    // $2,000 filed pay and a $500 unfiled deposit: $2,500 came in.
    const flows = flowsFrom(totalsOf([month('2026-10-01', 200000, 100000, false, 50000)]))
    expect(flows.months[0]).toMatchObject({ incomeCents: 250000, keptCents: 150000 })
    // A month whose only money in is unfiled still starts the history.
    const only = flowsFrom(
      totalsOf([month('2026-09-01', 0, 0, false, 1000), month('2026-10-01', 0, 0)]),
    )
    expect(only.months).toHaveLength(2)
  })

  it('keeps huge amounts exact', () => {
    const huge = 900_000_000_000_00
    const flows = flowsFrom(totalsOf([month('2026-10-01', huge, huge - 1)]))
    expect(flows.months[0]!.keptCents).toBe(1)
  })
})

describe('flowsDrill', () => {
  const label = (iso: string) => iso.slice(0, 7)

  it('gives the usual month as the answer, its pay less its spending, then each month newest first', () => {
    const flows = flowsFrom(
      totalsOf(
        [
          month('2026-09-01', 300000, 100000),
          month('2026-10-01', 300000, 400000),
          month('2026-11-01', 0, 50000, true),
        ],
        null,
        usualOf(420000, 370000),
      ),
    )
    const drill = flowsDrill(flows, label)
    expect(drill.subtitle).toBe('A usual month: your pay less your usual spending')
    expect(drill.figure).toEqual({ cents: 50000, tone: undefined })
    expect(mathSentence(drill.math, money)).toBe(
      'Kept a month $500 = Pay a month $4,200 minus spending a month $3,700',
    )
    expect(drill.math.note).toBe(
      'Pay is your paychecks alone; the bars count every dollar in. Spending holds a month’s share of the year’s big purchases, yearly costs and holidays. Transfers between your own accounts count as neither.',
    )
    expect(drill.items!.rows.map((row) => [row.label, row.detail, row.value])).toEqual([
      ['2026-11, so far', 'Short', { cents: 50000, tone: undefined }],
      ['2026-10', 'Short', { cents: 100000, tone: 'problem' }],
      ['2026-09', 'Kept', { cents: 200000, tone: undefined }],
    ])
    expect(drill.more).toEqual({ to: '/spending/activity', label: 'Open activity' })
  })

  it('says what it waits for, when a usual month runs short, and when its pay is an estimate', () => {
    expect(flowsDrill(flowsFrom(totalsOf([])), label).subtitle).toBe(
      'Shows once Leeway has seen your pay and a few weeks of spending',
    )
    const short = flowsDrill(flowsFrom(totalsOf([], null, usualOf(100000, 130000, true))), label)
    expect(short.figure).toEqual({ cents: 30000, tone: 'problem' })
    expect(short.math.result.label).toBe('Short a month')
    expect(short.math.note).toContain(
      'Pay is an estimate until your paydays settle into a schedule.',
    )
  })
})
