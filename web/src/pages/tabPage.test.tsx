import { screen } from '@testing-library/react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeServer, renderSignedIn, settingsWith } from '../test/fake'
import { TabPage, TriedPage } from './TabPage'

afterEach(() => vi.unstubAllGlobals())

/** Says which address the app is at, for any page a test does not draw. */
function Elsewhere() {
  const { pathname, search } = useLocation()
  return <p>At {pathname + search}</p>
}

function open(route: string, theme: 'night' | 'horizon') {
  fakeServer({})
  renderSignedIn(
    <Routes>
      <Route path="/plan" element={<TabPage current="The current page" rebuilt="The new page" />} />
      <Route path="/horizon/plan" element={<TriedPage tab="/plan">Trying it</TriedPage>} />
      <Route path="*" element={<Elsewhere />} />
    </Routes>,
    { route, settings: settingsWith({ appearance: { theme } }) },
  )
}

describe('a tab’s address', () => {
  it('opens the current page until the owner wears the new look', () => {
    open('/plan', 'night')
    expect(screen.getByText('The current page')).toBeVisible()
  })

  it('opens the new page once the owner wears the new look', () => {
    open('/plan', 'horizon')
    expect(screen.getByText('The new page')).toBeVisible()
  })

  it.each(['night', 'horizon'] as const)('sends an old link to one account on, in %s', (theme) => {
    open('/plan?select=abc', theme)
    expect(screen.getByText('At /accounts/abc')).toBeVisible()
  })
})

describe('the address a new page is tried at', () => {
  it('shows it under any other theme', () => {
    open('/horizon/plan', 'night')
    expect(screen.getByText('Trying it')).toBeVisible()
  })

  it('leads to the tab once that is the page there, with what the link asked for', () => {
    open('/horizon/plan?new=purchase', 'horizon')
    expect(screen.getByText('The new page')).toBeVisible()
  })
})
