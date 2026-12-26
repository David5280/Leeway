// The four tabs, each a question the app answers, in the order the tab bar,
// the sidebar and the number keys share. Everything here is plain data and
// pure functions, so the shell's pieces and their tests read the same list.

import { TAB_PLACES, type PlaceId } from '../../lib/places'
import { paths, SCREEN_ROUTES } from '../../routes'
import type { IconName } from '../ui'

export interface Tab {
  /** Where the tab opens; its deeper pages share this start (see tabFor). */
  to: string
  /** Its page rebuilt in the new look (web/src/horizon). */
  rebuilt: string
  label: string
  icon: IconName
  /** The tab's color, on its link when active and across its pages (lib/places.ts). */
  place: PlaceId
}

export const TABS: readonly Tab[] = [
  {
    to: paths.home(),
    rebuilt: paths.horizon(),
    label: 'Home',
    icon: 'overview',
    place: TAB_PLACES.home,
  },
  {
    to: paths.spending(),
    rebuilt: paths.horizonSpending(),
    label: 'Spending',
    icon: 'budgets',
    place: TAB_PLACES.spending,
  },
  {
    to: paths.plan(),
    rebuilt: paths.horizonPlan(),
    label: 'Plan',
    icon: 'wallet',
    place: TAB_PLACES.plan,
  },
  {
    to: paths.wealth(),
    rebuilt: paths.horizonWealth(),
    label: 'Wealth',
    icon: 'growth',
    place: TAB_PLACES.wealth,
  },
]

/**
 * The pages a tap deeper from Home: the accounts it lists live under
 * /accounts. Taken from the account page's route, up to its id, so the two
 * never drift apart.
 */
const HOME_DEEPER = SCREEN_ROUTES.account.replace(':id', '')

/**
 * The tab a path belongs to: the tab whose address it is, or starts with
 * followed by a slash, so /spending/activity lights Spending. Home owns "/"
 * and its accounts' pages, so the Inbox, Settings and Chat light no tab.
 */
export function tabFor(pathname: string): Tab | undefined {
  return TABS.find(
    (tab) =>
      pathname === tab.rebuilt ||
      (tab.to === '/'
        ? pathname === '/' || pathname.startsWith(HOME_DEEPER)
        : pathname === tab.to || pathname.startsWith(`${tab.to}/`)),
  )
}

/** Where a tab leads from a page: on one rebuilt in the new look, to its own rebuilt page. */
export function tabHref(tab: Tab, pathname: string): string {
  const inNewLook = TABS.some(({ rebuilt }) => rebuilt === pathname)
  return inNewLook ? tab.rebuilt : tab.to
}

/** Where focus means typing, so a key is the person's, never a shortcut. */
export function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  return target.matches('input, textarea, select')
}

/** The key presses tabKey reads. */
type KeyPress = Pick<
  KeyboardEvent,
  'key' | 'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'target' | 'defaultPrevented'
>

/**
 * The tab a key press switches to: keys 1 to 4, pressed alone, while focus is
 * not in a field. Undefined for every other press, which is left to the page.
 */
export function tabKey(press: KeyPress): Tab | undefined {
  if (press.defaultPrevented) return undefined
  if (press.altKey || press.ctrlKey || press.metaKey || press.shiftKey) return undefined
  if (isTyping(press.target)) return undefined
  // Only a single digit: "10" never arrives as one key, and "0" has no tab.
  if (!/^[1-9]$/.test(press.key)) return undefined
  return TABS[Number(press.key) - 1]
}
