// The page at a tab's address: the one rebuilt in the new look once the owner
// wears it (lib/look.ts), and the current one until then. Both are the same
// tab, so every link, email and assistant that leads there works with either.

import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useApp } from '../lib/app'
import { useSelectedAccount } from './OldAddresses'

export function TabPage({ current, rebuilt }: { current: ReactNode; rebuilt: ReactNode }) {
  const { theme } = useApp().settings.appearance
  // An old link to one account goes to that account's own page, whichever tab it named.
  const selected = useSelectedAccount()
  if (selected) return <Navigate to={selected} replace />
  return theme === 'horizon' ? rebuilt : current
}

/** A rebuilt page at the address it is tried at, which leads to `tab` itself once it is the tab. */
export function TriedPage({ tab, children }: { tab: string; children: ReactNode }) {
  const { theme } = useApp().settings.appearance
  const { search } = useLocation()
  return theme === 'horizon' ? <Navigate to={{ pathname: tab, search }} replace /> : children
}
