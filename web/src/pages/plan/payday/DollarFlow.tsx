// Where every dollar goes: the money to plan (the paycheck, and the cash
// already in checking) as one stack, flowing in ribbons into each line of the
// paycheck split, every bill, card, spending limit and saving step, each
// ribbon as thick as its share. A step's node fills as the banks show it
// done; money still to move flows along its ribbon, and stops once it lands.
// Spending money fills as it is spent, amber past its limit. When nothing
// goes to savings, an empty node says so. Every figure is the split's own
// (get_payday_playbook), drawn at the card's real width (useWidth). The rows
// under it say the same in words, so the drawing stays out of screen readers.

import type { CSSProperties } from 'react'
import { Money } from '../../../components/design/Money'
import { Icon } from '../../../components/ui'
import { useWidth } from '../../../lib/useWidth'
import { flowLayout, ribbonCenter, ribbonPath, type FlowItem } from './flowLayout'
import {
  isOver,
  isStep,
  JOB_OF,
  linePrecision,
  moneyToPlan,
  progressPercent,
  type TrackedLine,
  type TrackedSplit,
  withBillsAsOne,
} from './splitText'
import type { ToSavings } from './toSavingsText'

/** Room on the right for a node's name and amount. */
const LABEL_WIDTH = 150
/** The source stack's width, and the gap between it and the ribbons. */
const STACK_WIDTH = 12
/** A node's width at the end of its ribbon. */
const NODE_WIDTH = 10

/** A slice of the money to plan: the paycheck, what checking carried in, or how far the musts run short. */
type Source = FlowItem & { tone: 'in' | 'carried' | 'short' }

/** Where the money comes from, top to bottom. */
export function flowSources(split: TrackedSplit): Source[] {
  const sources: Source[] =
    split.carriedCents > 0
      ? [
          { key: 'paycheck', cents: split.paycheckCents, tone: 'in' },
          { key: 'carried', cents: split.carriedCents, tone: 'carried' },
        ]
      : // Overdrawn or nothing carried: the paycheck, less any overdraft, is all there is.
        [{ key: 'paycheck', cents: Math.max(0, moneyToPlan(split)), tone: 'in' }]
  if (split.shortCents > 0) sources.push({ key: 'short', cents: split.shortCents, tone: 'short' })
  return sources
}

/** A node on the right: a line of the split, or the empty savings node. */
interface FlowNode {
  key: string
  line: TrackedLine | null
}

/** The lines given money, and an empty savings node when savings get nothing. */
export function flowNodes(split: TrackedSplit, toSavings: Pick<ToSavings, 'cents'>): FlowNode[] {
  const nodes: FlowNode[] = withBillsAsOne(split)
    .lines.filter((line) => line.amountCents > 0)
    .map((line, index) => ({ key: `${line.kind}-${index}`, line }))
  if (toSavings.cents === 0) nodes.push({ key: 'savings-none', line: null })
  return nodes
}

/** A node's color: amber once spending is past its limit, else its job's own. */
const toneOf = (line: TrackedLine): string => (isOver(line) ? 'over' : JOB_OF[line.kind])

/** A node's name and amount, beside it, with a check once done. */
function NodeLabel({ line, at }: { line: TrackedLine | null; at: CSSProperties }) {
  return (
    <span className="flow-label small" style={at}>
      <span className="flow-label-name">
        <span className="ellipsis">{line ? line.label : 'Savings'}</span>
        {line?.done && <Icon name="check" size={12} />}
      </span>
      <span className="muted">
        {line ? <Money cents={line.amountCents} precision={linePrecision(line)} /> : '$0 for now'}
      </span>
    </span>
  )
}

/** The flow, drawn at the width it is given. */
export function DollarFlow({
  split,
  toSavings,
}: {
  split: TrackedSplit
  toSavings: Pick<ToSavings, 'cents'>
}) {
  const [ref, width] = useWidth<HTMLDivElement>(340)
  const sources = flowSources(split)
  const nodes = flowNodes(split, toSavings)
  const layout = flowLayout(
    sources,
    nodes.map((node) => ({ key: node.key, cents: node.line?.amountCents ?? 0 })),
  )
  const drawWidth = Math.max(120, width - LABEL_WIDTH)
  const x0 = STACK_WIDTH + 2
  const x1 = drawWidth - NODE_WIDTH
  return (
    <div ref={ref} className="dollar-flow" style={{ height: layout.height }} aria-hidden="true">
      <svg width={drawWidth} height={layout.height}>
        {layout.sources.map((source, index) => (
          <rect
            key={source.key}
            className={`flow-source flow-source-${sources[index]!.tone}`}
            x={0}
            y={source.y}
            width={STACK_WIDTH}
            height={Math.max(0, source.h - 1)}
            rx={2}
          />
        ))}
        {layout.lines.map((placed, index) => {
          const { line } = nodes[index]!
          const fill = line ? progressPercent(line) / 100 : 0
          // Money flows while a step waits to be done; a limit or a done step is still.
          const moving = line !== null && isStep(line) && !line.done
          return (
            <g key={placed.key} className={line ? `job-${toneOf(line)}` : 'job-saving is-empty'}>
              {placed.h > 0 && <path className="flow-ribbon" d={ribbonPath(x0, x1, placed)} />}
              {moving && <path className="flow-dash" d={ribbonCenter(x0, x1, placed)} />}
              <rect
                className="flow-node"
                x={x1}
                y={placed.nodeY}
                width={NODE_WIDTH}
                height={placed.nodeH}
                rx={2}
              />
              <rect
                className="flow-node-fill"
                x={x1}
                y={placed.nodeY + placed.nodeH * (1 - fill)}
                width={NODE_WIDTH}
                height={placed.nodeH * fill}
                rx={2}
              />
            </g>
          )
        })}
      </svg>
      {layout.lines.map((placed, index) => (
        <NodeLabel
          key={placed.key}
          line={nodes[index]!.line}
          at={{ top: placed.nodeY, height: placed.nodeH, left: drawWidth + 8 }}
        />
      ))}
    </div>
  )
}
