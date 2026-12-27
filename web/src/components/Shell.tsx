// The frame around every screen, in one of three shapes (shell/frame.ts):
//   - a phone: a header (the logo, then the Inbox bell and Settings) over the
//     page, and the four tabs in a bar along the bottom;
//   - a phone turned sideways: one slim top row with the logo, the four tabs
//     and the header's links, so the little height there is goes to the page;
//   - a computer or a tablet turned sideways: a sidebar on the left with the
//     logo, the four tabs, and the Inbox and Settings at its foot. A page in
//     the new look has the phone's top row there too, for the page's width.
// With an AI key, Ask Leeway is on every screen too (ask/AskButton.tsx): the
// last item of a phone's tab bar, or a round logo button in the bottom right
// corner elsewhere, that opens the conversation in a box in that corner. Keys
// 1 to 4 switch tabs in every shape, and "/" jumps to Ask Leeway. The page
// carries the place of the tab it belongs to (data-place), which colors its
// card labels, card tints and charts (styles/places.css); pages outside the
// tabs carry none. A tab's own
// page can ask for columns: on a wide screen its cards then sit in two to
// four balanced columns under the heading, the lead card first on the left
// (shell/useColumns.ts), and a single stack elsewhere. While a text field has
// focus the shell is marked as typing (shell/useTyping.ts), so on a touch
// screen the tab bar and Ask Leeway's button step out of the keyboard's way.
// A page can hand the shell its tab's sections (shell/sections.ts): a column
// of links between the sidebar and the page on a computer, a strip across the
// page's top elsewhere, where a swipe steps between them.

import { useRef, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useChatAvailable } from '../api/chat'
import { Helm } from './design/Helm'
import type { Look } from '../lib/look'
import { useLook } from '../lib/useLook'
import { paths } from '../routes'
import { AskBox } from './ask/AskBox'
import { AskButton } from './ask/AskButton'
import { useAskControls, useAskOffered, type AskControls } from './ask/AskProvider'
import { useSlashKey } from './ask/keys'
import { type Frame, useFrame } from './shell/frame'
import { HeaderLinks, SidebarFoot } from './shell/HeaderLinks'
import type { Sections } from './shell/sections'
import { TrialFoot } from './shell/TrialFoot'
import { SubTabs } from './shell/SubTabs'
import { TabLinks } from './shell/TabLinks'
import { tabFor } from './shell/tabs'
import { useColumns } from './shell/useColumns'
import { usePageReveal } from './shell/usePageReveal'
import { useSwipeSections } from './shell/useSwipeSections'
import { useTabKeys } from './shell/useTabKeys'
import { useTyping } from './shell/useTyping'
import { useHoldStart } from './startCover'
import { STARTING_WHEEL } from './Starting'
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

/** The phone's tab bar: the four tabs, then Ask Leeway when it is offered. */
function TabBar({ ask }: { ask: AskControls | null }) {
  return (
    <nav aria-label="Main" className="tabbar">
      <TabLinks className="tab" />
      {ask && <AskButton ask={ask} spot="bar" />}
    </nav>
  )
}

/** Ask Leeway's box, and its button in the corner where there is no tab bar to hold it. */
function AskLeeway({ ask, frame }: { ask: AskControls; frame: Frame }) {
  return (
    <>
      {frame !== 'tabbar' && <AskButton ask={ask} spot="corner" />}
      <AskBox ask={ask} />
    </>
  )
}

/**
 * The shell's classes: its frame; whether Ask Leeway is on it, so the page
 * keeps a strip clear for a button in the corner; whether the owner is typing,
 * so what is fixed to the bottom can make way for a keyboard; and whether a
 * column of sections sits beside the page. Then the look, when it is the new one.
 */
function shellClass(
  frame: Frame,
  ask: AskControls | null,
  typing: boolean,
  sideSections: boolean,
  look: Look,
): string {
  return [
    'shell',
    `shell-${frame}`,
    ...(ask ? ['shell-ask'] : []),
    ...(typing ? ['shell-typing'] : []),
    ...(sideSections ? ['shell-sections'] : []),
    ...(look === 'horizon' ? ['look-horizon'] : []),
  ].join(' ')
}

/** A tab's sections as sub-tabs: a column of their own beside the page on a computer, a strip in it elsewhere. */
function sectionTabs(sections: Sections | undefined, side: boolean, place?: string): ReactNode {
  if (!sections) return null
  // Outside the page, the column carries its tab's color itself.
  return (
    <SubTabs
      label={sections.label}
      sections={sections.list}
      side={side}
      place={side ? place : undefined}
    />
  )
}

/** The top of the page: the phone's header, or beside a sidebar only the screen's own buttons. */
function PageTop({ frame, actions }: { frame: Frame; actions?: ReactNode }) {
  if (frame !== 'sidebar') return <Header actions={actions} tabs={frame !== 'tabbar'} />
  return actions ? <div className="topbar topbar-actions">{actions}</div> : null
}

/** The large wheel over the page's place while its first data comes in. */
function PageWheel() {
  return (
    <div className="page-wheel" aria-hidden="true">
      <Helm size={STARTING_WHEEL} />
    </div>
  )
}

/** The page's classes: columns lays its cards out in columns on a wide screen. */
function pageClass(columns: boolean): string {
  return columns ? 'page page-columns' : 'page'
}

/**
 * Every screen inside the app's frame. `actions` are the screen's own buttons
 * for the top row (Home's Edit layout); beside a sidebar, which holds the
 * logo and links, that row shows only when there are some. `columns` is for a
 * tab's own page whose first child is its heading and whose next is its lead card.
 * `sections` are the pages of its tab, shown as sub-tabs. The new look, where
 * the page wears it (lib/look.ts), is drawn by horizon/look.css.
 */
export function Shell({
  children,
  actions,
  columns = false,
  sections,
}: {
  children: ReactNode
  actions?: ReactNode
  columns?: boolean
  sections?: Sections
}) {
  const { pathname } = useLocation()
  const look = useLook()
  const frame = useFrame(look)
  const page = useRef<HTMLDivElement>(null)
  useColumns(page, columns)
  const side = frame === 'sidebar'
  // A computer has no swipe; its sections sit in their own column.
  useSwipeSections(page, sections?.list, !side)
  const place = tabFor(pathname)?.place
  const ready = usePageReveal(pathname)
  useHoldStart(ready)
  const tabs = sectionTabs(sections, side, place)
  // Asks the server whether Chat is on, once; Ask Leeway's provider listens for the answer.
  useChatAvailable()
  const controls = useAskControls()
  // Offered on every screen but the full Chat page; "/" works there too, into its own box.
  const ask = useAskOffered()
  const typing = useTyping()
  useTabKeys()
  useSlashKey(controls?.available ? controls.open : null)
  return (
    <div className={shellClass(frame, ask, typing, side && tabs !== null, look)}>
      {side && <Sidebar />}
      {side && tabs}
      <div
        ref={page}
        className={pageClass(columns)}
        data-place={place}
        aria-busy={ready ? undefined : true}
      >
        <PageTop frame={frame} actions={actions} />
        {!side && tabs}
        {children}
        <TrialFoot />
      </div>
      {!ready && <PageWheel />}
      {frame === 'tabbar' && <TabBar ask={ask} />}
      {ask && <AskLeeway ask={ask} frame={frame} />}
    </div>
  )
}
