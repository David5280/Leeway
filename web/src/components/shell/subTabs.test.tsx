// A tab's sections in the shell: a column beside the page on a computer, a
// strip across its top on a phone, the lit one marked as the current page,
// and a swipe on a phone stepping between them, but never on something that
// scrolls sideways, takes typing or reads a chart, and never on a computer.

import { fireEvent, screen, within } from '@testing-library/react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeServer, renderSignedIn } from '../../test/fake'
import { COMPUTER, PHONE, windowOf } from '../../test/frames'
import { Shell } from '../Shell'
import type { Sections } from './sections'
import { ownGesture } from './useSwipeSections'

afterEach(() => vi.unstubAllGlobals())

const SECTIONS: Sections = {
  label: 'Spending',
  list: [
    { to: '/spending', label: 'Overview', icon: 'overview', path: '/spending' },
    { to: '/spending/activity', label: 'Activity', icon: 'activity', path: '/spending/activity' },
    { to: '/spending/bills', label: 'Bills', icon: 'receipt', path: '/spending/bills' },
  ],
}

/** Shows where the router is, as the address bar would. */
function Address() {
  const { pathname } = useLocation()
  return <output aria-label="Address">{pathname}</output>
}

/** A Spending page at `route` with its sections, a sideways chart and a field. */
function renderSections(route: string) {
  fakeServer({
    count_notifications: () => ({ unread: 0 }),
    get_chat_status: () => ({ available: false }),
  })
  return renderSignedIn(
    <Routes>
      <Route
        path="*"
        element={
          <Shell sections={SECTIONS}>
            <h1>A section</h1>
            <div aria-label="Chart" style={{ overflowX: 'auto' }}>
              <span>bars</span>
            </div>
            <input aria-label="Note" />
            <svg aria-label="Readable chart">
              <rect className="chart-hit" data-testid="chart-hit" />
              <g className="hz-picture" data-testid="picture" />
            </svg>
            <Address />
          </Shell>
        }
      />
    </Routes>,
    { route },
  )
}

const nav = () => screen.getByRole('navigation', { name: 'Spending sections' })
const address = () => screen.getByRole('status', { name: 'Address' })

/** A one-finger sweep on `target`, from (startX, 300) to (endX, 300). */
function sweep(target: Element, startX: number, endX: number) {
  fireEvent.touchStart(target, { touches: [{ clientX: startX, clientY: 300 }] })
  fireEvent.touchEnd(target, { changedTouches: [{ clientX: endX, clientY: 300 }] })
}

describe('sections in the shell', () => {
  it('stands them in a column beside the page on a computer, the lit one current', () => {
    windowOf(COMPUTER)
    const { container } = renderSections('/spending/activity')
    expect(nav()).toHaveClass('subtabs-side')
    expect(container.querySelector('.shell')).toHaveClass('shell-sections')
    // Outside the page, it carries Spending's color itself.
    expect(nav()).toHaveAttribute('data-place', 'spend')
    expect(within(nav()).getByRole('link', { name: 'Activity' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(within(nav()).getByRole('link', { name: 'Overview' })).not.toHaveAttribute(
      'aria-current',
    )
  })

  it('runs them in a strip across the page on a phone', () => {
    windowOf(PHONE)
    const { container } = renderSections('/spending')
    expect(nav()).not.toHaveClass('subtabs-side')
    expect(container.querySelector('.page')).toContainElement(nav())
    expect(container.querySelector('.shell')).not.toHaveClass('shell-sections')
  })
})

describe('swiping between sections on a phone', () => {
  it('steps to the next section on a sweep left, and back on a sweep right', () => {
    windowOf(PHONE)
    renderSections('/spending')
    const heading = screen.getByRole('heading', { name: 'A section' })
    sweep(heading, 250, 100)
    expect(address()).toHaveTextContent('/spending/activity')
    sweep(screen.getByRole('heading', { name: 'A section' }), 100, 250)
    expect(address()).toHaveTextContent(/^\/spending$/)
  })

  it('stays put past the last section, and on a short or two-finger touch', () => {
    windowOf(PHONE)
    renderSections('/spending/bills')
    const heading = screen.getByRole('heading', { name: 'A section' })
    sweep(heading, 250, 100)
    sweep(heading, 250, 220)
    fireEvent.touchStart(heading, {
      touches: [
        { clientX: 250, clientY: 300 },
        { clientX: 260, clientY: 300 },
      ],
    })
    fireEvent.touchEnd(heading, { changedTouches: [{ clientX: 100, clientY: 300 }] })
    // A lift with no touch before it changes nothing either.
    fireEvent.touchEnd(heading, { changedTouches: [{ clientX: 100, clientY: 300 }] })
    expect(address()).toHaveTextContent('/spending/bills')
  })

  it('leaves a sweep on a field to the field', () => {
    windowOf(PHONE)
    renderSections('/spending')
    sweep(screen.getByRole('textbox', { name: 'Note' }), 250, 100)
    expect(address()).toHaveTextContent(/^\/spending$/)
  })

  it("leaves a finger read along a chart to the chart's readout", () => {
    windowOf(PHONE)
    renderSections('/spending')
    sweep(screen.getByTestId('chart-hit'), 250, 100)
    sweep(screen.getByTestId('picture'), 250, 100)
    expect(address()).toHaveTextContent(/^\/spending$/)
  })

  it('never swipes on a computer, where the sections have their own column', () => {
    windowOf(COMPUTER)
    renderSections('/spending')
    sweep(screen.getByRole('heading', { name: 'A section' }), 250, 100)
    expect(address()).toHaveTextContent(/^\/spending$/)
  })
})

describe('ownGesture', () => {
  it('counts something that scrolls sideways with room to, up to the page', () => {
    const page = document.createElement('div')
    const chart = document.createElement('div')
    const bar = document.createElement('span')
    chart.style.overflowX = 'auto'
    chart.append(bar)
    page.append(chart)
    document.body.append(page)
    // Nothing to scroll yet: a sweep there is the page's.
    expect(ownGesture(bar, page)).toBe(false)
    Object.defineProperty(chart, 'scrollWidth', { value: 600 })
    Object.defineProperty(chart, 'clientWidth', { value: 300 })
    expect(ownGesture(bar, page)).toBe(true)
    page.remove()
  })

  it('counts nothing that is not an element', () => {
    expect(ownGesture(null, document.body)).toBe(false)
  })
})
