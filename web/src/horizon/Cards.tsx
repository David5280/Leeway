// The working part of a page in the new look, under its picture: the cards
// where the owner enters and changes what the picture is drawn from. They are
// the very cards the current pages use, so there is one of each to keep
// right, in the same balanced columns on a wide screen.

import { useRef, type ReactNode } from 'react'
import { useColumns } from '../components/shell/useColumns'

export function Cards({
  title,
  id,
  about,
  controls,
  children,
}: {
  title: string
  /** For a link further up the page that leads here. */
  id?: string
  /** A line under the title, like the dates the cards are for. */
  about?: string
  /** Buttons at the title's end. */
  controls?: ReactNode
  children: ReactNode
}) {
  const page = useRef<HTMLElement>(null)
  useColumns(page, true)
  return (
    <section ref={page} id={id} className="hz-cards page-columns" aria-label={title}>
      <header className="hz-cards-head">
        <div>
          <h2>{title}</h2>
          {about && <p className="muted">{about}</p>}
        </div>
        {controls}
      </header>
      {children}
    </section>
  )
}
