// How things stand at the moment looked at, beside a picture that can be
// moved along: its name, up to three figures and one line. Shared by every
// page with such a picture.

import type { ReactNode } from 'react'
import { Money } from '../components/design/Money'

/** One figure under its name; `tone` colors it by its job. */
export function Figure({ name, cents, tone = '' }: { name: string; cents: number; tone?: string }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd className={tone}>
        <Money cents={cents} />
      </dd>
    </div>
  )
}

export function Standing({
  title,
  note,
  children,
}: {
  title: string
  note: ReactNode
  children: ReactNode
}) {
  return (
    <section className="hz-readout" aria-live="polite" aria-label="Where things stand">
      <h2>{title}</h2>
      <dl>{children}</dl>
      <p>{note}</p>
    </section>
  )
}
