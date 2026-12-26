// Lays a tab's page out in balanced columns on a wide screen (columns.ts
// decides how many and where each card goes). The stylesheet says when: it
// makes the page a grid of 1px rows only in a computer's frame at 1280px and
// up (styles/shell.css). This gives the grid as many columns as the page's
// width holds, two to four, and places each card in it by its measured
// height. It measures again whenever a card changes size (as data loads, a
// card opens or the window is resized) or a card comes or goes, so the
// columns stay level. Once someone uses the page (a tap, a key, a focus), a card
// that only grows or shrinks keeps its column and the cards below it shift, so
// nothing jumps across the page under their hand; a new width or a card coming
// or going shares the cards out afresh. Placing writes the column count
// straight onto the page and the grid position onto each card: React never
// sets those properties, so nothing re-renders.

import { useLayoutEffect, type RefObject } from 'react'
import { columnsFor, placeBlocks, type Block, type Columns } from './columns'

/**
 * Which cards run across: the page's heading, the frame's own rows above it
 * (the tabs and sections, where they sit in the page), and any card marked
 * page-across (one long list, which sets itself in columns of its own). The
 * lead card after the heading starts the left column.
 */
function acrossOf(cards: HTMLElement[]): boolean[] {
  const heading = cards.findIndex((card) => !card.matches('.topbar, .subtabs'))
  return cards.map((card, index) => index <= heading || card.classList.contains('page-across'))
}

/** Clears what place() wrote, back to the stylesheet's single stack. */
function clear(page: HTMLElement, cards: HTMLElement[]) {
  page.style.gridTemplateColumns = ''
  delete page.dataset.columns
  for (const card of cards) {
    card.style.gridColumn = ''
    card.style.gridRow = ''
  }
}

/**
 * Places every card of `page`, keeping each in the column `keep` gives when
 * there is one, or clears them when the stylesheet gives the page no grid.
 * Returns the columns used, or null when it cleared.
 */
function place(page: HTMLElement, keep?: Columns): Columns | null {
  const cards = Array.from(page.children).filter((c): c is HTMLElement => c instanceof HTMLElement)
  const style = getComputedStyle(page)
  if (style.display !== 'grid') {
    clear(page, cards)
    return null
  }
  const gap = parseFloat(style.columnGap) || 0
  // The width inside the page's gutters, which is what the columns share.
  const gutters = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0)
  const columns = columnsFor(page.clientWidth - gutters, gap)
  // Written only when the count changes: a new template resizes the cards
  // being watched, which would set the watch off again in the same frame.
  const template = `repeat(${columns}, minmax(0, 1fr))`
  if (page.dataset.columns !== String(columns)) {
    page.style.gridTemplateColumns = template
    page.dataset.columns = String(columns)
  }
  const across = acrossOf(cards)
  const blocks: Block[] = cards.map((card, index) => ({
    // Whole pixels, since each grid row is one pixel tall.
    height: Math.ceil(card.getBoundingClientRect().height),
    across: across[index]!,
  }))
  const { placements } = placeBlocks(blocks, gap, columns, keep)
  placements.forEach(({ column, top }, index) => {
    const card = cards[index]!
    card.style.gridColumn = column === null ? '1 / -1' : String(column + 1)
    // Grid lines count from 1; a card that shows nothing still takes one row.
    card.style.gridRow = `${Math.round(top) + 1} / span ${Math.max(1, blocks[index]!.height)}`
  })
  return placements.map((p) => p.column)
}

/** What the last full share-out was made for: the cards' columns, the page's width and card count. */
interface Shared {
  columns: Columns
  width: number
  count: number
}

/** Keeps `page`'s cards in balanced columns while `enabled` (a tab's own page). */
export function useColumns(page: RefObject<HTMLElement | null>, enabled: boolean) {
  useLayoutEffect(() => {
    const element = page.current
    if (!enabled || !element || typeof ResizeObserver === 'undefined') return
    let shared: Shared | null = null
    let touched = false
    const touch = () => {
      touched = true
    }
    const relayout = () => {
      const width = element.clientWidth
      const count = element.children.length
      if (touched && shared && shared.width === width && shared.count === count) {
        place(element, shared.columns)
        return
      }
      const columns = place(element)
      shared = columns && { columns, width, count }
    }
    // Any use of the page: from then on a card's own change keeps the columns.
    const uses = ['pointerdown', 'keydown', 'focusin'] as const
    for (const use of uses) element.addEventListener(use, touch)
    // Every card's size: a card grows as its data loads, and all of them
    // change width with the window. The page itself is not watched, since
    // placing the cards changes its height and would set the watch off again.
    const sizes = new ResizeObserver(relayout)
    const watch = () => {
      sizes.disconnect()
      for (const card of element.children) sizes.observe(card)
    }
    // A card added or removed (data arriving, a panel opening) is watched too.
    const cards = new MutationObserver(() => {
      watch()
      relayout()
    })
    cards.observe(element, { childList: true })
    watch()
    relayout()
    return () => {
      sizes.disconnect()
      cards.disconnect()
      for (const use of uses) element.removeEventListener(use, touch)
      clear(element, Array.from(element.children) as HTMLElement[])
    }
  }, [page, enabled])
}
