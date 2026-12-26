// This paycheck as a picture: the money on the left, a band to each job it
// has, as thick as its share, solid as far as it is done. The jobs themselves
// are buttons on the right, and the one pressed is told about in the readout.

import { Icon } from '../../components/ui'
import { Money } from '../../components/design/Money'
import { useWidth } from '../../lib/useWidth'
import { flowNodes, flowSources } from '../../pages/plan/payday/DollarFlow'
import { flowLayout, ribbonPath } from '../../pages/plan/payday/flowLayout'
import {
  isKept,
  isLimit,
  isOver,
  JOB_OF,
  linePrecision,
  progressPercent,
  type TrackedLine,
  type TrackedSplit,
} from '../../pages/plan/payday/splitText'
import { toGo } from './paycheck'

/** A finger's height for each job, however small its share. */
const SIZE = { stackHeight: 300, minNode: 56, gap: 4 }
const STACK_WIDTH = 14
/** The words beside the bands: this share of the width, between these. */
const WORDS = { share: 0.44, least: 196, most: 400 }
/** From the end of a band to its words. */
const WORDS_GAP = 10

const TONE = {
  bills: 'bills',
  debt: 'owe',
  essentials: 'everyday',
  fun: 'fun',
  saving: 'save',
} as const

/** A job's color; spending past its limit wears the color of what is owed. */
const toneOf = (line: TrackedLine) => (isOver(line) ? 'owe' : TONE[JOB_OF[line.kind]])

export function PaycheckFlow({
  split,
  picked,
  onPick,
}: {
  split: TrackedSplit
  /** The job told about, by its place in the picture; null for the whole paycheck. */
  picked: number | null
  onPick: (index: number | null) => void
}) {
  const [measure, width] = useWidth<HTMLDivElement>(360)
  const lines = flowLines(split)
  const sources = flowSources(split)
  const layout = flowLayout(
    sources,
    lines.map((line, index) => ({ key: `${line.kind}-${index}`, cents: line.amountCents })),
    SIZE,
  )
  const words = Math.min(WORDS.most, Math.max(WORDS.least, width * WORDS.share))
  const end = width - words - WORDS_GAP
  return (
    <div ref={measure} className="hz-flow" style={{ height: layout.height }}>
      <svg width={end} height={layout.height} aria-hidden="true">
        {layout.sources.map((source, index) => (
          <rect
            key={source.key}
            y={source.y}
            width={STACK_WIDTH}
            height={Math.max(0, source.h - 1)}
            rx={3}
            className={`hz-source-${sources[index]!.tone}`}
          />
        ))}
        {layout.lines.map((placed, index) => {
          const line = lines[index]!
          const doneThick = (placed.h * progressPercent(line)) / 100
          return (
            <g
              key={placed.key}
              className={`hz-${toneOf(line)} ${picked !== null && picked !== index ? 'hz-dimmed' : ''}`}
            >
              <path className="hz-band" d={ribbonPath(STACK_WIDTH + 2, end, placed)} />
              {doneThick > 0 && (
                <path
                  className="hz-fill"
                  d={ribbonPath(STACK_WIDTH + 2, end, { ...placed, h: doneThick })}
                />
              )}
            </g>
          )
        })}
      </svg>
      <ul>
        {layout.lines.map((placed, index) => (
          <li
            key={placed.key}
            style={{ top: placed.nodeY, height: placed.nodeH, left: end + WORDS_GAP }}
          >
            <Job
              line={lines[index]!}
              pressed={picked === index}
              onPress={() => onPick(picked === index ? null : index)}
            />
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Every line given money, in the order the paycheck pays them, its bills as one. */
export const flowLines = (split: TrackedSplit): TrackedLine[] =>
  flowNodes(split, { cents: 1 }).flatMap(({ line }) => line ?? [])

function Job({
  line,
  pressed,
  onPress,
}: {
  line: TrackedLine
  pressed: boolean
  onPress: () => void
}) {
  return (
    <button type="button" className="hz-job" aria-pressed={pressed} onClick={onPress}>
      <span className="hz-job-name">{line.label}</span>
      <span className="hz-job-state">
        <strong>
          <Money cents={line.amountCents} precision={linePrecision(line)} />
        </strong>{' '}
        <State line={line} />
      </span>
    </button>
  )
}

/** How far a job has got, in a word or two; the readout gives the rest. */
function State({ line }: { line: TrackedLine }) {
  if (line.done) {
    return (
      <small>
        <Icon name="check" size={14} /> Done
      </small>
    )
  }
  if (isOver(line)) {
    return (
      <small className="hz-tone-owe">
        <Money cents={line.doneCents - line.amountCents} /> past it
      </small>
    )
  }
  if (isKept(line)) return <small>stays in checking</small>
  if (!isLimit(line) && line.doneCents === 0) return <small>Not yet</small>
  return (
    <small>
      <Money cents={toGo(line)} /> {isLimit(line) ? 'left' : 'to go'}
    </small>
  )
}
