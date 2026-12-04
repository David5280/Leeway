// The Settings menu: on a wide screen a list beside the settings, its groups
// gathered under short area headings; on a phone a row of pills that scrolls
// sideways, the areas set apart by a thin rule. Each item is a link to its
// group's address, so the menu works with the keyboard, Back, and opening in
// a new tab.

import { useEffect, useRef } from 'react'
import { NavLink } from 'react-router-dom'
import { Icon } from '../../components/ui'
import { groupsIn, SETTINGS_AREAS } from './groups'
import { settingsPath } from './paths'

export function GroupMenu({ current }: { current: string }) {
  const menu = useRef<HTMLElement>(null)
  const currentLink = useRef<HTMLAnchorElement>(null)

  // On a phone the open group's pill may sit off the side of the row, say
  // after following a link to the last group; bring it into view. Only then:
  // the side menu has nothing to scroll sideways, and scrolling to its link
  // would move the page too.
  useEffect(() => {
    const row = menu.current
    if (row && row.scrollWidth > row.clientWidth) {
      currentLink.current?.scrollIntoView({ block: 'nearest', inline: 'center' })
    }
  }, [current])

  return (
    <nav ref={menu} aria-label="Settings groups" className="settings-menu">
      {SETTINGS_AREAS.map((area) => (
        <div
          key={area.id}
          role="group"
          aria-labelledby={`settings-area-${area.id}`}
          className="settings-area"
        >
          {/* Hidden on a phone, where the rule between areas does its work,
              but still the group's name to a screen reader. */}
          <span id={`settings-area-${area.id}`} className="settings-area-title">
            {area.title}
          </span>
          {groupsIn(area.id).map((group) => (
            <NavLink
              key={group.id}
              to={settingsPath(group.id)}
              ref={group.id === current ? currentLink : undefined}
              className="settings-link"
              // Tabbing along the phone's row moves past its edge; keep the
              // focused pill in view, clear of the fade (see scroll-padding-inline).
              onFocus={(event) =>
                event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' })
              }
            >
              <Icon name={group.icon} size={16} />
              {group.title}
            </NavLink>
          ))}
        </div>
      ))}
    </nav>
  )
}
