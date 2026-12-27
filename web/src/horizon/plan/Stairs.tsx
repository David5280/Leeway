// Money as steps down from what came in: each part takes its piece off what
// the one before left, so the bars together are the whole.

import { Money } from '../../components/design/Money'

export interface Stair {
  name: string
  /** The job its money has, which gives its color (look.css). */
  tone: 'everyday' | 'bills' | 'goal' | 'owe' | 'save' | 'other' | 'free' | 'fun'
  cents: number
  /** Where its bar starts and ends, as shares of the widest the drawing goes. */
  from: number
  to: number
  /** What it is, when its name cannot say it all. */
  about?: string
  /** What all the steps come down to, said in bold. */
  endsAt?: true
}

export function Stairs({ steps }: { steps: Stair[] }) {
  return (
    <ol className="hz-stairs">
      {steps.map(({ name, tone, cents, from, to, about, endsAt }) => (
        <li key={`${name} ${to}`} className={`hz-${tone}${endsAt ? ' hz-ends-at' : ''}`}>
          <span>{name}</span>
          <Money cents={cents} />
          <span
            className="hz-stair"
            style={{ marginLeft: `${from * 100}%`, marginRight: `${(1 - to) * 100}%` }}
          />
          {about && <span className="hz-stair-about">{about}</span>}
        </li>
      ))}
    </ol>
  )
}
