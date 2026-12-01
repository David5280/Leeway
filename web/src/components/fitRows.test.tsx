// FitRows shows only the rows that fit its box whole, and none before it can
// measure. jsdom has no layout, so these tests give each row a height and the
// box a size by hand.

import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FitRows, rowsThatFit } from './FitRows'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('rowsThatFit', () => {
  it('counts the rows that end inside the box', () => {
    expect(rowsThatFit([50, 108, 166], 130)).toBe(2)
  })

  it('counts a row that ends exactly at the edge', () => {
    expect(rowsThatFit([50, 108], 108)).toBe(2)
  })

  it('stops at the first row past the edge, even if a later one would fit', () => {
    expect(rowsThatFit([50, 140, 60], 100)).toBe(1)
  })

  it('fits none in a box with no height, and all in a tall one', () => {
    expect(rowsThatFit([58, 116], 0)).toBe(0)
    expect(rowsThatFit([58, 116], 1000)).toBe(2)
    expect(rowsThatFit([], 100)).toBe(0)
  })
})

/** Lays rows out 58px apart, 50px tall, in a box `height` px tall, and measures at once. */
function layOut(height: number) {
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(50)
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return [...(this.parentElement?.children ?? [])].indexOf(this) * 58
  })
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(height)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
}

function rows() {
  return ['One', 'Two', 'Three'].map((name) => <p key={name}>{name}</p>)
}

describe('FitRows', () => {
  it('shows the rows that fit whole and hides the one that would be cut off', () => {
    layOut(130)
    render(<FitRows>{rows()}</FitRows>)
    expect(screen.getByText('One').parentElement).not.toHaveClass('fit-row-out')
    expect(screen.getByText('Two').parentElement).not.toHaveClass('fit-row-out')
    expect(screen.getByText('Three').parentElement).toHaveClass('fit-row-out')
  })

  it('hides every row while it cannot measure', () => {
    render(<FitRows>{rows()}</FitRows>)
    for (const name of ['One', 'Two', 'Three']) {
      expect(screen.getByText(name).parentElement).toHaveClass('fit-row-out')
    }
  })
})
