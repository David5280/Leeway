// Rows that fill whatever height their box is given and no more. On Home a
// card at the end of a column grows so both columns end level
// (styles.css, .band-column); a list card puts that space to use by showing
// more of its rows. The box takes no height of its own, so it never makes the
// card taller, and a row it can't show whole is hidden rather than cut off.

import { Children, isValidElement, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

/** How many rows fit whole: rows count from the top until one ends past the box's height. */
export function rowsThatFit(bottoms: number[], height: number): number {
  const first = bottoms.findIndex((bottom) => bottom > height)
  return first === -1 ? bottoms.length : first
}

export function FitRows({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const rows = Children.toArray(children)
  // None until measured, so a row never shows cut off, even for a moment.
  const [fitting, setFitting] = useState(0)

  useLayoutEffect(() => {
    const element = box.current
    // Without layout (an old browser, or tests) the extra rows stay hidden.
    if (!element || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      // Each row's bottom edge, measured from the top of the box (it is their offset parent).
      const bottoms = [...element.children].map((row) => {
        const { offsetTop, offsetHeight } = row as HTMLElement
        return offsetTop + offsetHeight
      })
      setFitting(rowsThatFit(bottoms, element.clientHeight))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [rows.length])

  return (
    <div ref={box} className="fit-rows">
      {rows.map((row, index) => (
        // Hidden rows keep their place, so measuring them again gives the same answer.
        <div
          key={isValidElement(row) && row.key !== null ? row.key : index}
          className={index < fitting ? 'fit-row' : 'fit-row fit-row-out'}
        >
          {row}
        </div>
      ))}
    </div>
  )
}
