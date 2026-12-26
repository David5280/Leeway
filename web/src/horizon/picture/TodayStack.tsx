// Today's money as one stack, each dollar in the color of its job, with a
// handle on top of what goes to the cards. Dragging it moves money between the
// cards and fun, and everything the picture shows follows.

import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { REACH, textWidth, type MoneyScale } from './scale'

/** One job in the stack; `tone` names its color in horizon.css. */
export interface StackPart {
  tone: 'owe' | 'save' | 'bills' | 'everyday' | 'fun' | 'free'
  label: string
  cents: number
}

/** A part this tall has room for its name inside. */
const ROOM_FOR_LABEL = 18
const LABEL_INSET = 8
/** The gap left between two parts, so neighbors never blur together. */
const GAP = 2
const KEY_STEP = 2_500
const PAGE_STEP = 10_000
/** Dragging this close to a snapping amount lands on it, in pixels. */
const SNAP = 7

export interface CardsHandle {
  cents: number
  least: number
  most: number
  /** Amounts worth landing on, like the plan's own. */
  snaps: number[]
  onChange: (cents: number) => void
}

/** The amount a key press moves the handle to, or null for any other key. */
export function keyAmount(key: string, { cents, least, most }: CardsHandle): number | null {
  switch (key) {
    case 'ArrowUp':
    case 'ArrowRight':
      return cents + KEY_STEP
    case 'ArrowDown':
    case 'ArrowLeft':
      return cents - KEY_STEP
    case 'PageUp':
      return cents + PAGE_STEP
    case 'PageDown':
      return cents - PAGE_STEP
    case 'Home':
      return least
    case 'End':
      return most
    default:
      return null
  }
}

const within = (cents: number, { least, most }: CardsHandle) =>
  Math.min(most, Math.max(least, cents))

/** Where a drag lands: on an amount worth landing on when it is close, else on whole dollars. */
export function snapped(cents: number, handle: CardsHandle, centsPerPixel: number): number {
  const near = handle.snaps.find((snap) => Math.abs(snap - cents) <= SNAP * centsPerPixel)
  return within(near ?? Math.round(cents / 100) * 100, handle)
}

/** Each part's place in the stack: the first stands on the line, the rest on each other. */
function stacked(parts: StackPart[], scale: MoneyScale) {
  let top = scale.baseline
  return parts
    .filter((part) => part.cents > 0)
    .map((part) => {
      const height = part.cents * scale.held
      top -= height
      return { ...part, y: top, height }
    })
}

export function TodayStack({
  parts,
  width,
  scale,
  handle,
}: {
  parts: StackPart[]
  width: number
  scale: MoneyScale
  /** Null with no cards to pay. */
  handle: CardsHandle | null
}) {
  const bars = stacked(parts, scale)
  return (
    <g>
      {bars.map((bar) => (
        <g key={bar.tone} className={`hz-${bar.tone}`}>
          <rect
            x={0}
            y={bar.y}
            width={width}
            height={Math.max(1, bar.height - GAP)}
            rx={3}
            className="hz-fill"
          />
          <BarLabel bar={bar} width={width} handleY={handle && handleHeight(handle, scale)} />
        </g>
      ))}
      {handle && <Handle handle={handle} width={width} scale={scale} />}
    </g>
  )
}

/** Where the handle stands: on top of what goes to the cards. */
const handleHeight = (handle: CardsHandle, scale: MoneyScale): number =>
  scale.baseline - handle.cents * scale.held

/** A part's name and amount, or the name alone, or neither: what fits in it beside the handle. */
function BarLabel({
  bar,
  width,
  handleY,
}: {
  bar: StackPart & { y: number; height: number }
  width: number
  handleY: number | null
}) {
  const { money } = useApp()
  const middle = bar.y + bar.height / 2
  const besideHandle = handleY !== null && Math.abs(middle - handleY) < REACH + ROOM_FOR_LABEL / 2
  const room = width - LABEL_INSET - (besideHandle ? REACH : 0)
  if (bar.height < ROOM_FOR_LABEL || textWidth(bar.label) > room) return null
  const withAmount = textWidth(`${bar.label} `) + textWidth(money(bar.cents)) <= room
  return (
    <text x={LABEL_INSET} y={middle + 4} className="hz-on-fill">
      {bar.label}
      {withAmount && (
        <>
          {' '}
          <Money as="tspan" cents={bar.cents} />
        </>
      )}
    </text>
  )
}

function Handle({
  handle,
  width,
  scale,
}: {
  handle: CardsHandle
  width: number
  scale: MoneyScale
}) {
  const { money } = useApp()
  const grabbed = useRef<{ y: number; cents: number } | null>(null)
  const y = handleHeight(handle, scale)

  const onKeyDown = (event: KeyboardEvent) => {
    const amount = keyAmount(event.key, handle)
    if (amount === null) return
    event.preventDefault()
    handle.onChange(within(amount, handle))
  }
  const onPointerDown = (event: PointerEvent<SVGGElement>) => {
    event.stopPropagation()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    grabbed.current = { y: event.clientY, cents: handle.cents }
  }
  const onPointerMove = (event: PointerEvent) => {
    if (!grabbed.current) return
    event.stopPropagation()
    const { y: from, cents } = grabbed.current
    const moved = (from - event.clientY) / scale.held
    handle.onChange(snapped(cents + moved, handle, 1 / scale.held))
  }
  const release = () => {
    grabbed.current = null
  }
  return (
    <g
      className="hz-handle"
      role="slider"
      tabIndex={0}
      aria-label="To your debt today"
      aria-orientation="vertical"
      aria-valuemin={Math.round(handle.least / 100)}
      aria-valuemax={Math.round(handle.most / 100)}
      aria-valuenow={Math.round(handle.cents / 100)}
      aria-valuetext={money(handle.cents)}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={release}
      onPointerCancel={release}
    >
      {/* Wider than it looks, so a thumb finds it. */}
      <circle cx={width} cy={y} r={REACH} className="hz-touch" />
      <circle cx={width} cy={y} r={11} className="hz-knob" />
      <path d={`M${width - 4} ${y - 2.5}l4 -4l4 4M${width - 4} ${y + 2.5}l4 4l4 -4`} />
    </g>
  )
}
