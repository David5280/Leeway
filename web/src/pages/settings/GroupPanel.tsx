// One Settings group: its heading under the area it sits in, its one-line
// description, and its sections.

import { useEffect, useRef } from 'react'
import { Icon } from '../../components/ui'
import { areaOf, type SettingsGroup } from './groups'
import { SectionTitlesShown } from './Section'

export function GroupPanel({ group }: { group: SettingsGroup }) {
  const heading = useRef<HTMLDivElement>(null)

  // Switching groups from far down a long one would otherwise open the new
  // group partway down; this brings its heading back into view if it is not.
  useEffect(() => {
    heading.current?.scrollIntoView({ block: 'nearest' })
  }, [group.id])

  return (
    <div className="stack settings-panel">
      {/* A div, not a header: outside a landmark, a header is the page's banner. */}
      <div ref={heading} className="settings-head">
        <span className="settings-eyebrow">{areaOf(group).title}</span>
        <div className="settings-title">
          <span className="section-icon" aria-hidden="true">
            <Icon name={group.icon} size={18} />
          </span>
          <h2>{group.title}</h2>
        </div>
        <p className="muted">{group.description}</p>
      </div>
      <SectionTitlesShown.Provider value={group.sections.length > 1}>
        {group.sections.map((Section, index) => (
          // A group's sections never change order while it is open.
          <Section key={index} />
        ))}
      </SectionTitlesShown.Provider>
    </div>
  )
}
