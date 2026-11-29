// Placing a tab's cards in two balanced columns (useColumns.ts). jsdom has no
// layout, so the stylesheet's grid, each card's height and the size watcher
// are stood in for here; columns.test.ts covers where each card goes.

import { act, fireEvent, render } from '@testing-library/react'
import { useRef, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useColumns } from './useColumns'

/** The size watchers made, so a test can say a card changed size. */
let watchers: { notify: () => void; watched: Set<Element> }[] = []
/** Whether the stylesheet gives the page its grid (a wide screen). */
let wide = true

beforeEach(() => {
  watchers = []
  wide = true
  vi.stubGlobal(
    'ResizeObserver',
    class {
      watched = new Set<Element>()
      constructor(callback: () => void) {
        watchers.push({ notify: callback, watched: this.watched })
      }
      observe(element: Element) {
        this.watched.add(element)
      }
      disconnect() {
        this.watched.clear()
      }
    },
  )
  // Each card is as tall as its data-height; the page is a grid with a 24px gap while wide.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    return { height: Number(this.dataset.height ?? 0) } as DOMRect
  })
  const real = window.getComputedStyle
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element) =>
    (element as HTMLElement).classList.contains('page')
      ? ({ display: wide ? 'grid' : 'flex', columnGap: '24px' } as CSSStyleDeclaration)
      : real(element),
  )
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

/** A page with a heading, a lead and `heights` cards; a button adds one more. */
function Page({
  heights,
  enabled = true,
  across = -1,
}: {
  heights: number[]
  enabled?: boolean
  /** The card, by index, marked to run across both columns. */
  across?: number
}) {
  const page = useRef<HTMLDivElement>(null)
  const [cards, setCards] = useState(heights)
  useColumns(page, enabled)
  return (
    <>
      <button onClick={() => setCards([...cards, 100])}>Add a card</button>
      <div ref={page} className="page">
        <h1 data-height={40}>Spending</h1>
        <section data-height={200}>Lead</section>
        {cards.map((height, i) => (
          <section key={i} data-height={height} className={i === across ? 'page-across' : ''}>
            Card {i}
          </section>
        ))}
      </div>
    </>
  )
}

const cardsOf = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLElement>('.page > *'))
const places = (container: HTMLElement) =>
  cardsOf(container).map((card) => `${card.style.gridColumn} ${card.style.gridRow}`)

describe('useColumns', () => {
  it('puts the heading across, the lead first on the left, then each card at its height', () => {
    const { container } = render(<Page heights={[300, 700, 350]} />)
    // The columns start below the heading (40 + 24). The tall card alone on the
    // right levels the lead and the two shorter cards on the left.
    expect(places(container)).toEqual([
      '1 / -1 1 / span 40',
      '1 65 / span 200',
      '1 289 / span 300',
      '2 65 / span 700',
      '1 613 / span 350',
    ])
  })

  it('places them again when a card changes size or a card is added', async () => {
    const { container, getByText } = render(<Page heights={[300, 700]} />)
    expect(places(container).slice(1)).toEqual([
      '1 65 / span 200',
      '1 289 / span 300',
      '2 65 / span 700',
    ])
    // The first card grows taller than the second: they trade columns.
    cardsOf(container)[2]!.dataset.height = '900'
    act(() => watchers.at(-1)!.notify())
    expect(places(container).slice(2)).toEqual(['2 65 / span 900', '1 289 / span 700'])
    // A new card is seen after the render, as the browser tells of it, and
    // goes under the shorter column.
    await act(async () => getByText('Add a card').click())
    expect(places(container)[4]).toBe('2 989 / span 100')
    expect(watchers.at(-1)!.watched.has(cardsOf(container)[4]!)).toBe(true)
  })

  it('runs a card marked page-across under both columns, and shares out the cards on either side', () => {
    const { container } = render(<Page heights={[300, 900, 100]} across={1} />)
    // The lead and the first card side by side, the long list across, the last card under it.
    expect(places(container).slice(1)).toEqual([
      '1 65 / span 200',
      '2 65 / span 300',
      '1 / -1 389 / span 900',
      '1 1313 / span 100',
    ])
  })

  it('keeps each card in its column once the page is in use, until the width changes', () => {
    const { container } = render(<Page heights={[300, 700]} />)
    const page = container.querySelector<HTMLElement>('.page')!
    fireEvent.pointerDown(page)
    // The first card grows, as one opens: it stays on the left and only what is below it moves.
    cardsOf(container)[2]!.dataset.height = '900'
    act(() => watchers.at(-1)!.notify())
    expect(places(container).slice(2)).toEqual(['1 289 / span 900', '2 65 / span 700'])
    // A new window width shares the cards out again.
    Object.defineProperty(page, 'clientWidth', { configurable: true, value: 1400 })
    act(() => watchers.at(-1)!.notify())
    expect(places(container).slice(2)).toEqual(['2 65 / span 900', '1 289 / span 700'])
  })

  it('leaves a single stack where the stylesheet gives no grid, and when not asked', () => {
    wide = false
    const { container } = render(<Page heights={[300, 700]} />)
    expect(places(container).every((place) => place === ' ')).toBe(true)
    const off = render(<Page heights={[300]} enabled={false} />)
    expect(places(off.container).every((place) => place === ' ')).toBe(true)
  })
})
