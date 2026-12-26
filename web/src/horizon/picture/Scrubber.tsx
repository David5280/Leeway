// One part of the picture as a drawing at its real size that can be moved
// along: a pointer over it, or a finger across it, picks the moment the
// readout tells about. A range input under it, seen only by its focus ring,
// does the same for a keyboard or a screen reader. Up and down still scrolls.

import type { PointerEvent, ReactNode } from 'react'
import { useWidth } from '../../lib/useWidth'

export function Scrubber({
  label,
  valueText,
  value,
  most,
  height,
  valueAt,
  onChange,
  children,
}: {
  /** What moving along it picks, for a screen reader. */
  label: string
  /** Where it stands now, in words. */
  valueText: string
  value: number
  most: number
  height: number
  /** The value at a place across the drawing, in pixels. */
  valueAt: (x: number, width: number) => number
  onChange: (value: number) => void
  children: (width: number) => ReactNode
}) {
  const [measure, width] = useWidth<HTMLDivElement>(360)
  const onPointer = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    onChange(valueAt(event.clientX - box.left, width))
  }
  return (
    <div ref={measure} className="hz-scrub">
      <input
        type="range"
        className="visually-hidden"
        aria-label={label}
        aria-valuetext={valueText}
        min={0}
        max={most}
        value={Math.round(value)}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <svg
        width="100%"
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="group"
        aria-label={label}
        onPointerMove={onPointer}
        onPointerDown={onPointer}
      >
        {children(width)}
      </svg>
    </div>
  )
}
