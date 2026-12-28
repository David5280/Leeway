// Why spending changed: each category's rise or fall drawn from a line down the
// middle, in two colors for buying more often and paying more each time. What
// went up reaches right, what went down reaches left.

import type { SpendingDriver, SpendingDrivers } from '../../../../server/src/domain/spendingDrivers'
import { useAction } from '../../api/hooks'
import { Money } from '../../components/design/Money'
import { DriverWords } from '../../components/DriverWords'
import { changeBars, reachOf, SAME_CENTS } from '../../lib/spendingChange'
import { Legend, type LegendEntry } from '../Legend'

const LEGEND: LegendEntry[] = [
  ['everyday', 'How often'],
  ['fun', 'What each costs'],
]

const TONES = { often: 'hz-everyday', price: 'hz-fun' }

export function WhyChanged() {
  const { data } = useAction('get_spending_drivers')
  if (!data?.change || data.change.drivers.length === 0) return null
  const { change } = data
  const reach = reachOf(change.drivers)
  return (
    <section className="hz-block" aria-labelledby="why-changed">
      <h2 id="why-changed">
        <Title cents={change.changeCents} />
      </h2>
      <p className="hz-hint">
        The last {change.days / 7} ordinary weeks beside the {change.days / 7} before. Bills, the
        holidays and one-offs aside.
      </p>
      <Legend entries={LEGEND} />
      <ul className="hz-bars">
        {change.drivers.map((driver) => (
          <Driver key={driver.categoryId} driver={driver} days={change.days} reach={reach} />
        ))}
      </ul>
    </section>
  )
}

function Title({ cents }: { cents: SpendingDrivers['changeCents'] }) {
  if (Math.abs(cents) < SAME_CENTS) return <>Everyday spending holds steady, but parts moved</>
  const up = cents > 0
  return (
    <>
      Everyday spending is {up ? 'up' : 'down'}{' '}
      <span className={up ? 'hz-tone-owe' : 'hz-tone-save'}>
        <Money cents={Math.abs(cents)} />
      </span>{' '}
      a month
    </>
  )
}

function Driver({ driver, days, reach }: { driver: SpendingDriver; days: number; reach: number }) {
  const half = (way: 1 | -1) =>
    changeBars(driver, way, reach).map(({ why, widthPercent }) => (
      <span key={why} className={`hz-bar ${TONES[why]}`} style={{ width: `${widthPercent}%` }} />
    ))
  return (
    <li>
      <span>{driver.name}</span>
      <span className="hz-both-ways" aria-hidden="true">
        <span>{half(-1)}</span>
        <span>{half(1)}</span>
      </span>
      <strong>
        <Money cents={driver.changeCents} sign="change" />
      </strong>
      <span className="hz-bar-about">
        <DriverWords driver={driver} days={days} />
      </span>
    </li>
  )
}
