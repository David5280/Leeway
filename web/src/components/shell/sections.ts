// A tab's sections: the pages inside one tab (Spending's Overview, Activity,
// Budgets and so on), broadest first. The shell shows them as a column of
// links beside the page on a computer and a strip across its top on a phone,
// where a swipe steps from one to the next (useSwipeSections.ts). Pure.

import type { IconName } from '../ui'

/** One page of a tab, as its section link shows it. */
export interface Section {
  /** Where the link goes, query included (a period the tab is on carries over). */
  to: string
  label: string
  icon: IconName
  /** The route path the section answers to, without its query. */
  path: string
  /**
   * Whether the pages beneath `path` count as this section too. The tab's own
   * first page leaves it off, or every page of the tab would light it.
   */
  deeper?: boolean
}

/** Whether `section` is the page at `pathname`, or one beneath it when it counts those. */
function answers(section: Section, pathname: string): boolean {
  if (pathname === section.path) return true
  return section.deeper === true && pathname.startsWith(`${section.path}/`)
}

/** The index of the section showing at `pathname`, or -1 when none is. */
export function sectionAt(sections: readonly Section[], pathname: string): number {
  return sections.findIndex((section) => answers(section, pathname))
}

/**
 * The section a step of `step` (1 for the next, -1 for the one before) lands
 * on from `pathname`, or null at either end or off the sections altogether.
 */
export function sectionStep(
  sections: readonly Section[],
  pathname: string,
  step: 1 | -1,
): Section | null {
  const current = sectionAt(sections, pathname)
  if (current === -1) return null
  return sections[current + step] ?? null
}

/** A tab's sections and the tab's name, as a page hands them to the shell. */
export interface Sections {
  label: string
  list: readonly Section[]
}
