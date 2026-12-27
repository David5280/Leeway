// One amount in a list of them on one scale: its name, what it comes to, a bar
// as long as its share of the most, and a line on it below.

import type { ReactNode } from 'react'
import { Money } from '../../components/design/Money'

export function SideRow({
  name,
  cents,
  most,
  tone,
  children,
}: {
  name: string
  cents: number
  /** The largest in the list, whose bar is the whole width. */
  most: number
  tone: 'hz-owe' | 'hz-save'
  children?: ReactNode
}) {
  return (
    <li>
      <span>{name}</span>
      <strong>
        <Money cents={cents} />
      </strong>
      <span
        className={`hz-bar ${tone}`}
        style={{ width: `${(cents / most) * 100}%` }}
        aria-hidden="true"
      />
      {children && <small>{children}</small>}
    </li>
  )
}
