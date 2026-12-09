// The Settings menu's areas (settings/groups.tsx): every group sits under one
// of a few headed areas, the menu shows them in that order, and the open
// group's heading names its area.

import { screen, within } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { fakeServer, renderSignedIn, weeklyEmailHandlers } from '../../test/fake'
import { SCREEN_ROUTES } from '../../routes'
import { SettingsPage } from '../Settings'
import { areaOf, findGroup, groupsIn, SETTINGS_AREAS, SETTINGS_GROUPS } from './groups'

function renderSettings(route: string) {
  fakeServer({
    list_accounts: () => [],
    list_tokens: () => [],
    list_connected_apps: () => [],
    list_connections: () => [],
    ...weeklyEmailHandlers(),
  })
  renderSignedIn(
    <Routes>
      <Route path={SCREEN_ROUTES.settings} element={<SettingsPage />} />
    </Routes>,
    { route },
  )
}

describe('Settings areas', () => {
  it('keeps each area together, in area order, so the menu order is the list order', () => {
    const byArea = SETTINGS_AREAS.flatMap((area) => groupsIn(area.id))
    expect(byArea.map((group) => group.id)).toEqual(SETTINGS_GROUPS.map((group) => group.id))
  })

  it('has no empty area, and money first', () => {
    for (const area of SETTINGS_AREAS) expect(groupsIn(area.id).length).toBeGreaterThan(0)
    expect(groupsIn('money').map((group) => group.title)).toEqual([
      'Your money plan',
      'Budgeting',
      'Your name',
      'Paystub',
      'Retirement',
    ])
  })

  it('gives every group a drawing of its own', () => {
    const icons = SETTINGS_GROUPS.map((group) => group.icon)
    expect(new Set(icons).size).toBe(icons.length)
  })

  it('names the area a group sits under', () => {
    expect(areaOf(findGroup('calendar')!).title).toBe('Accounts and data')
    expect(areaOf(findGroup('sign-in')!).title).toBe('App and sign-in')
    expect(areaOf(findGroup('ai')!).title).toBe('AI')
  })

  it('shows each area as a named group of links in the menu', () => {
    renderSettings('/settings/banks')
    const menu = screen.getByRole('navigation', { name: 'Settings groups' })
    expect(within(menu).getAllByRole('group')).toHaveLength(SETTINGS_AREAS.length)
    for (const area of SETTINGS_AREAS) {
      expect(within(menu).getByRole('group', { name: area.title })).toBeInTheDocument()
    }
    const alerts = within(menu).getByRole('group', { name: 'Alerts' })
    expect(
      within(alerts)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Notifications', 'Email'])
    // Each link carries its group's drawing beside the name.
    expect(alerts.querySelectorAll('.settings-link svg')).toHaveLength(2)
  })

  it('heads the open group with its area and its drawing', () => {
    renderSettings('/settings/widget')
    const head = screen.getByRole('heading', { level: 2, name: 'Widget' }).closest('.settings-head')
    expect(head).toHaveTextContent('App and sign-inWidget')
    expect(head!.querySelector('.section-icon svg')).not.toBeNull()
  })
})
