// What the owner's next $100 does in a year in each place it could go, as
// bars on one scale, best place first, so it is plain why the best move wins.

import { Link } from 'react-router-dom'
import { Money } from '../components/design/Money'
import { paths } from '../routes'
import { EmployerAdds } from './EmployerAdds'
import type { Horizon } from './outcome'

type Use = Horizon['nextDollar']['uses'][number]

/** What the comparison is worked out on: $100, in cents. */
const AMOUNT_CENTS = 10_000

const NAMES: Record<Use['kind'], (name: string) => string> = {
  match: () => 'Get what your job adds',
  free_statement: (name) => `Keep ${name} free of interest`,
  debt: (name) => `Pay down ${name}`,
  invest: () => 'Invest it',
  savings: () => 'Keep it in savings',
}

const TONES: Record<Use['kind'], string> = {
  match: 'hz-save',
  free_statement: 'hz-owe',
  debt: 'hz-owe',
  invest: 'hz-save',
  savings: 'hz-everyday',
}

export function NextDollar({ nextDollar }: { nextDollar: Horizon['nextDollar'] }) {
  const { uses, close } = nextDollar
  const most = Math.max(...uses.map((use) => use.range?.high ?? use.percent))
  const width = (percent: number) => `${Math.max(1, (percent / most) * 100)}%`
  return (
    <section className="hz-block" aria-labelledby="next-dollar">
      <h2 id="next-dollar">
        What your next <Money cents={AMOUNT_CENTS} /> does in a year
      </h2>
      <ul className="hz-bars">
        {uses.map((use) => (
          <li key={`${use.kind}-${use.accountId}`} className={TONES[use.kind]}>
            <span>{NAMES[use.kind](use.name ?? '')}</span>
            <span className="hz-bar" style={{ width: width(use.percent) }} aria-hidden="true" />
            <strong>
              <Money cents={use.percent * 100} precision="cents" />
            </strong>
          </li>
        ))}
      </ul>
      <p className="hz-hint">{noteFor(uses, close)}</p>
      {uses.some((use) => use.kind === 'debt') && (
        <Link to={paths.cardPayoff()} className="hz-link">
          See what a lower rate would save
        </Link>
      )}
      <EmployerAdds />
    </section>
  )
}

/** The one thing worth knowing about how they compare. */
function noteFor(uses: Use[], close: boolean): string {
  const [first] = uses
  if (close) return 'The first two are close, so pick the one you like better.'
  if (first?.kind === 'match') {
    return 'Nothing else comes near it. Ask your employer to put in more from each paycheck until you get all of it.'
  }
  if (first?.kind === 'free_statement') {
    return 'Left unpaid, a card also charges interest on each new purchase, so keeping it clear comes first.'
  }
  if (first?.kind === 'debt')
    return 'Paying down debt is a sure gain. Investing is only a likely one.'
  return 'Investing is a middle guess, and some years lose money. Savings are safe.'
}
