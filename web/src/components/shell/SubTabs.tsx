// A tab's sections as links (sections.ts): a column beside the page on a
// computer (`side`), a strip across the page's top elsewhere, which scrolls
// sideways when the sections outrun the screen and keeps the lit one in view.
// The lit one is marked as the current page for screen readers. The column
// sits outside the page, so it carries the tab's place itself for its color.

import { useEffect, useRef } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Icon } from '../ui'
import { sectionAt, type Section } from './sections'

export function SubTabs({
  label,
  sections,
  side,
  place,
}: {
  /** The tab's name, so the list reads as "Spending sections". */
  label: string
  sections: readonly Section[]
  side: boolean
  /** The tab's place (lib/places.ts), for the column outside the page. */
  place?: string
}) {
  const { pathname } = useLocation()
  const current = sectionAt(sections, pathname)
  const lit = useRef<HTMLAnchorElement>(null)
  // A strip scrolls the lit section into view, so a swipe never hides where it landed.
  useEffect(() => {
    if (!side) lit.current?.scrollIntoView?.({ block: 'nearest', inline: 'center' })
  }, [side, current])
  return (
    <nav
      aria-label={`${label} sections`}
      className={side ? 'subtabs subtabs-side' : 'subtabs'}
      data-place={place}
    >
      {sections.map((section, index) => {
        const active = index === current
        return (
          <Link
            key={section.path}
            ref={active ? lit : undefined}
            to={section.to}
            className={active ? 'subtab active' : 'subtab'}
            aria-current={active ? 'page' : undefined}
          >
            <Icon name={section.icon} size={18} />
            <span>{section.label}</span>
          </Link>
        )
      })}
    </nav>
  )
}
