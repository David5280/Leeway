// What every page in the new look shares: how wide a screen has to be for its
// widest layout, and how a page says it could not be read.

import type { ReactNode } from 'react'

/** A computer, where a picture's parts sit side by side (sheets/screens.css). */
export const WIDE = '(min-width: 1080px)'

export const Problem = ({ children }: { children: ReactNode }) => (
  <p className="hz-say" role="alert">
    {children}
  </p>
)
