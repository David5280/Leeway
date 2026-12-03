// The frame around every screen, in one of three shapes (shell/frame.ts):
//   - a phone: a header (the logo, then the Inbox bell and Settings) over the
//     page, and the four tabs in a bar along the bottom;
//   - a phone turned sideways: one slim top row with the logo, the four tabs
//     and the header's links, so the little height there is goes to the page;
//   - a computer or a tablet turned sideways: a sidebar on the left with the
//     logo, the four tabs, and the Inbox and Settings at its foot.
// With an AI key, Ask Leeway is on every screen too (ask/AskFab.tsx): a round
// logo button in the bottom right corner that opens the conversation in a box
// anchored there. Keys 1 to 5 switch tabs in every
// shape, and "/" jumps to Ask Leeway. The page carries the place of the tab
// it belongs to (data-place), which colors its card labels, card tints and
// charts (styles/places.css); pages outside the tabs carry none. A tab's own
// page can ask for columns: on a wide screen its cards then sit in two
// balanced columns under the heading, the lead card first on the left
// (shell/useColumns.ts), and a single stack elsewhere. While a text field has
// focus the shell is marked as typing (shell/useTyping.ts), so on a touch
// screen the tab bar and Ask Leeway's button step out of the keyboard's way.

import { useRef, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useChatAvailable } from '../api/chat'
import { paths } from '../routes'
import { AskFab, useAskOffered } from './ask/AskFab'
import { useAskControls, type AskControls } from './ask/AskProvider'
import { useSlashKey } from './ask/keys'
import { type Frame, useFrame } from './shell/frame'
import { HeaderLinks, SidebarFoot } from './shell/HeaderLinks'
import { TabLinks } from './shell/TabLinks'
import { tabFor } from './shell/tabs'
import { useColumns } from './shell/useColumns'
import { useTabKeys } from './shell/useTabKeys'
import { useTyping } from './shell/useTyping'
import { Logo } from './ui'

/** The logo and name, a link home. */
function Brand() {
  return (
    <Link to={paths.home()} className="brand" aria-label="Leeway home">
      <Logo />
      <span className="brand-name">leeway</span>
    </Link>
  )
}

/** The computer's sidebar: the logo, the four tabs, then the Inbox and Settings. */
function Sidebar() {
  return (
    <header className="sidebar">
      <Brand />
      <nav aria-label="Main" className="side-tabs">
        <TabLinks className="side-link" />
      </nav>
      <SidebarFoot />
    </header>
  )
}

/**
 * The phone's header: the logo, then the Inbox bell, Settings and the
 * screen's actions. Turned sideways it also holds the four tabs (`tabs`).
 */
function Header({ actions, tabs }: { actions?: ReactNode; tabs?: boolean }) {
  return (
    <header className="topbar">
      <Brand />
      {tabs && (
        <nav aria-label="Main" className="row-tabs">
          <TabLinks className="row-tab" />
        </nav>
      )}
      <div className="row">
        <HeaderLinks />
        {actions}
      </div>
    </header>
  )
}

/**
 * The shell's classes: its frame; whether Ask Leeway is on it, so the page's
 * end leaves room for its button and nothing rests under it; and whether the
 * owner is typing, so what is fixed to the bottom can make way for a keyboard.
 */
function shellClass(frame: Frame, ask: AskControls | null, typing: boolean): string {
  return [
    'shell',
    `shell-${frame}`,
    ...(ask ? ['shell-ask'] : []),
    ...(typing ? ['shell-typing'] : []),
  ].join(' ')
}

/** The page's classes: columns lays its cards out in two columns on a wide screen. */
function pageClass(columns: boolean): string {
  return columns ? 'page page-columns' : 'page'
}

/**
 * Every screen inside the app's frame. `actions` are the screen's own buttons
 * for the top row (Home's Edit layout); beside a sidebar, which holds the
 * logo and links, that row shows only when there are some. `columns` is for a
 * tab's own page whose first child is its heading and whose next is its lead card.
 */
export function Shell({
  children,
  actions,
  columns = false,
}: {
  children: ReactNode
  actions?: ReactNode
  columns?: boolean
}) {
  const frame = useFrame()
  const page = useRef<HTMLDivElement>(null)
  useColumns(page, columns)
  const place = tabFor(useLocation().pathname)?.place
  // Asks the server whether Chat is on, once; Ask Leeway's provider listens for the answer.
  useChatAvailable()
  const controls = useAskControls()
  // Offered on every screen but the full Chat page; "/" works there too, into its own box.
  const ask = useAskOffered()
  const typing = useTyping()
  useTabKeys()
  useSlashKey(controls?.available ? controls.open : null)
  return (
    <div className={shellClass(frame, ask, typing)}>
      {frame === 'sidebar' && <Sidebar />}
      <div ref={page} className={pageClass(columns)} data-place={place}>
        {frame === 'sidebar' ? (
          actions && <div className="topbar topbar-actions">{actions}</div>
        ) : (
          <Header actions={actions} tabs={frame === 'short'} />
        )}
        {children}
      </div>
      {frame === 'tabbar' && (
        <nav aria-label="Main" className="tabbar">
          <TabLinks className="tab" />
        </nav>
      )}
      {ask && <AskFab ask={ask} frame={frame} />}
    </div>
  )
}
