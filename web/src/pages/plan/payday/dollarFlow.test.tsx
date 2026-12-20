// Where every dollar goes: the money to plan flowing into each line of the
// paycheck split. The geometry (flowLayout.ts) is tested alone; the drawing
// on Your plan is tested for what it shows.

import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Playbook } from '../../../api/client'
import { planServer, renderPlanning } from '../../../test/planning'
import { playbookOf, SPLIT, SPLIT_JOBS } from '../../../test/playbook'
import { flowNodes, flowSources } from './DollarFlow'
import { FLOW, flowLayout, ribbonCenter, ribbonPath } from './flowLayout'

describe('flowLayout', () => {
  it('takes each line from the stack in turn and centers it in its node', () => {
    const layout = flowLayout(
      [{ key: 'pay', cents: 100_000 }],
      [
        { key: 'a', cents: 75_000 },
        { key: 'b', cents: 25_000 },
      ],
    )
    // 200px for $1,000: $750 is 150px, $250 is 50px.
    expect(layout.sources).toEqual([{ key: 'pay', y: 0, h: 200 }])
    expect(layout.lines).toEqual([
      { key: 'a', h: 150, y0: 0, y1: 0, nodeY: 0, nodeH: 150 },
      { key: 'b', h: 50, y0: 150, y1: 156, nodeY: 156, nodeH: 50 },
    ])
    expect(layout.height).toBe(206)
  })

  it('gives a sliver room for its name, and an empty node no ribbon', () => {
    const layout = flowLayout(
      [{ key: 'pay', cents: 100_000 }],
      [
        { key: 'big', cents: 99_000 },
        { key: 'sliver', cents: 1_000 },
        { key: 'none', cents: 0 },
      ],
    )
    const [, sliver, none] = layout.lines
    expect(sliver).toMatchObject({ h: 2, nodeH: FLOW.minNode, y1: sliver!.nodeY + 16 })
    expect(none).toMatchObject({ h: 0, y0: 200, nodeH: FLOW.minNode })
  })

  it('scales to the larger total when the lines outrun the money', () => {
    const layout = flowLayout([{ key: 'pay', cents: 50_000 }], [{ key: 'a', cents: 100_000 }])
    expect(layout.sources[0]!.h).toBe(100)
    expect(layout.lines[0]!.h).toBe(200)
  })

  it('stands at its stack height with nothing to place', () => {
    expect(flowLayout([], [])).toEqual({ sources: [], lines: [], height: FLOW.stackHeight })
  })

  it('draws a band between both ends and its center line', () => {
    const line = { h: 10, y0: 0, y1: 40 }
    expect(ribbonPath(0, 100, line)).toBe('M0,0 C50,0 50,40 100,40 L100,50 C50,50 50,10 0,10 Z')
    expect(ribbonCenter(0, 100, line)).toBe('M0,5 C50,5 50,45 100,45')
  })
})

describe('flowSources', () => {
  it('stacks the paycheck over what checking carried in', () => {
    expect(flowSources({ ...SPLIT, carriedCents: 40_000 })).toEqual([
      { key: 'paycheck', cents: 210_000, tone: 'in' },
      { key: 'carried', cents: 40_000, tone: 'carried' },
    ])
  })

  it('takes an overdraft off the paycheck, and adds how far the musts run short', () => {
    expect(flowSources({ ...SPLIT, carriedCents: -10_000, shortCents: 5_000 })).toEqual([
      { key: 'paycheck', cents: 200_000, tone: 'in' },
      { key: 'short', cents: 5_000, tone: 'short' },
    ])
    expect(flowSources({ ...SPLIT, paycheckCents: 0, carriedCents: -10_000 })).toEqual([
      { key: 'paycheck', cents: 0, tone: 'in' },
    ])
  })
})

describe('flowNodes', () => {
  it('has a node for each line given money, bills as one, and none for a card given nothing', () => {
    const labels = flowNodes(SPLIT, { cents: 14_000 }).map((node) => node.line?.label)
    expect(labels).toEqual([
      'Bills this paycheck pays',
      'Acme Card',
      'Essentials',
      'Fun money',
      'Emergency fund',
    ])
  })

  it('adds an empty savings node when savings get nothing', () => {
    expect(flowNodes(SPLIT, { cents: 0 }).at(-1)).toEqual({ key: 'savings-none', line: null })
  })
})

function show(playbook: Playbook) {
  planServer({ get_payday_playbook: () => playbook })
  renderPlanning('/plan')
}

const flow = async () => {
  await screen.findByRole('region', { name: "Every dollar's job" })
  return document.querySelector<HTMLElement>('.dollar-flow')!
}

describe('Where every dollar goes', () => {
  it('names each line with its amount and checks off what is done', async () => {
    show(playbookOf({ split: SPLIT }))
    const drawn = await flow()
    expect(drawn).toHaveAttribute('aria-hidden', 'true')
    const labels = [...drawn.querySelectorAll('.flow-label')].map((label) => label.textContent)
    expect(labels).toEqual([
      'Bills this paycheck pays$1,260.00',
      'Acme Card$200.00',
      'Essentials$400',
      'Fun money$100',
      'Emergency fund$140',
    ])
    expect(drawn.querySelectorAll('.flow-label svg')).toHaveLength(1)
  })

  it('moves money only along the steps still to do', async () => {
    show(playbookOf({ split: SPLIT }))
    const drawn = await flow()
    // The bills (one still unpaid) and the card; the fund is done and spending is a limit.
    expect(drawn.querySelectorAll('.flow-dash')).toHaveLength(2)
    expect(drawn.querySelector('.job-saving .flow-dash')).toBeNull()
  })

  it('fills each node as far as it got', async () => {
    show(playbookOf({ split: SPLIT }))
    const drawn = await flow()
    const fills = [...drawn.querySelectorAll('.flow-node-fill')]
    const nodes = [...drawn.querySelectorAll('.flow-node')]
    const share = (index: number) =>
      Number(fills[index]!.getAttribute('height')) / Number(nodes[index]!.getAttribute('height'))
    // $50 of the card's $200 is a quarter; the fund is full.
    expect(share(1)).toBeCloseTo(0.25)
    expect(share(4)).toBe(1)
  })

  it('shows savings waiting at $0 when nothing goes there', async () => {
    const lines = SPLIT.lines.filter((line) => line.kind !== 'emergency_fund')
    show(
      playbookOf({
        split: { ...SPLIT, lines },
        jobs: SPLIT_JOBS.filter((job) => job.kind !== 'saving'),
      }),
    )
    const drawn = await flow()
    expect(drawn.querySelector('.is-empty .flow-node')).not.toBeNull()
    expect(drawn).toHaveTextContent('Savings$0 for now')
  })
})
