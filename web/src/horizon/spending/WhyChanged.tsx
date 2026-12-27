// Why spending changed: each category's rise or fall drawn from a line down the
// middle, in two colors for buying more often and paying more each time. What
// went up reaches right, what went down reaches left.

import type { SpendingDriver, SpendingDrivers } from '../../../../server/src/domain/spendingDrivers'
import { perMonth } from '../../../../server/src/lib/periods'
import { useAction } from '../../api/hooks'
import { Money } from '../../components/design/Money'
import { Legend, type LegendEntry } from '../Legend'

const LEGEND: LegendEntry[] = [
  ['everyday', 'How often'],
  ['fun', 'What each costs'],
]

/** Under this much a month, the whole is called the same. */
const SAME_CENTS = 2_000

export function WhyChanged() {
  const { data } = useAction('get_spending_drivers')
  if (!data?.change || data.change.drivers.length === 0) return null
  const { change } = data
  const reach = Math.max(...change.drivers.map(reachOf))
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

const partsOf = ({ oftenCents, priceCents }: SpendingDriver) => [
  { tone: 'everyday', cents: oftenCents },
  { tone: 'fun', cents: priceCents },
]

/** How far a category reaches to its longer side. */
function reachOf(driver: SpendingDriver): number {
  const side = (sign: 1 | -1) =>
    partsOf(driver).reduce((sum, { cents }) => sum + Math.max(0, sign * cents), 0)
  return Math.max(side(1), side(-1))
}

function Driver({ driver, days, reach }: { driver: SpendingDriver; days: number; reach: number }) {
  const { name, changeCents, now, before } = driver
  const half = (sign: 1 | -1) =>
    partsOf(driver)
      .filter(({ cents }) => sign * cents > 0)
      .map(({ tone, cents }) => (
        <span
          key={tone}
          className={`hz-bar hz-${tone}`}
          style={{ width: `${(Math.abs(cents) / reach) * 100}%` }}
        />
      ))
  return (
    <li>
      <span>{name}</span>
      <span className="hz-both-ways" aria-hidden="true">
        <span>{half(-1)}</span>
        <span>{half(1)}</span>
      </span>
      <strong>
        <Money cents={changeCents} sign="change" />
      </strong>
      <span className="hz-bar-about">
        <Often now={perMonth(now.count, days)} before={perMonth(before.count, days)} />{' '}
        <Each now={now.eachCents} before={before.eachCents} />
      </span>
    </li>
  )
}

const Often = ({ now, before }: { now: number; before: number }) => (
  <>
    {now} purchases a month{now === before ? ', as before' : `, was ${before}`}.
  </>
)

/** Compared as shown, in whole units, so two amounts that read the same never "changed". */
const Each = ({ now, before }: { now: number; before: number }) => (
  <>
    <Money cents={now} /> each
    {Math.round(now / 100) !== Math.round(before / 100) && (
      <>
        , was <Money cents={before} />
      </>
    )}
    .
  </>
)
