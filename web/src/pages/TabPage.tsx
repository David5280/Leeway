// The page at an address that has two: the one rebuilt in the new look while
// the app wears it (lib/look.ts), and the current one otherwise. Both answer
// the same address, so every link, email and assistant that leads there works
// with either.

import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { useLook } from '../lib/useLook'
import { useSelectedAccount } from './OldAddresses'

export function TabPage({ current, rebuilt }: { current: ReactNode; rebuilt: ReactNode }) {
  const look = useLook()
  // An old link to one account goes to that account's own page, whichever tab it named.
  const selected = useSelectedAccount()
  if (selected) return <Navigate to={selected} replace />
  return look === 'horizon' ? rebuilt : current
}
