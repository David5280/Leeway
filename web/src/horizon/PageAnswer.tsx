// Every page's answer: the one thing to know, in the page's largest words,
// with a plain sentence or two under it when there is more to say.

import type { ReactNode } from 'react'

export const Answer = ({ title, children }: { title: ReactNode; children?: ReactNode }) => (
  <header className="hz-headline">
    <h1>{title}</h1>
    {children && <p className="hz-why">{children}</p>}
  </header>
)
