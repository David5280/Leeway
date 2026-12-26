// The working part of a page in the new look, under its picture: the cards
// where the owner enters and changes what the picture is drawn from. They are
// the very cards the current pages use, so there is one of each to keep
// right, in the same balanced columns on a wide screen.

import { useRef, type ReactNode } from 'react'
import { useColumns } from '../components/shell/useColumns'

export function Cards({ title, children }: { title: string; children: ReactNode }) {
  const page = useRef<HTMLElement>(null)
  useColumns(page, true)
  return (
    <section ref={page} className="hz-cards page-columns" aria-label={title}>
      <h2>{title}</h2>
      {children}
    </section>
  )
}
