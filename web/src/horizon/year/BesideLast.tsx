// A year beside the one before it: whether more went out or less, both years'
// money in and out drawn to one scale, and the categories that moved the most, each drawn from a line down the
// middle: more reaches right, less reaches left.

import { Link } from 'react-router-dom'
import { Money } from '../../components/design/Money'
import { paths } from '../../routes'
import { moveOf, type Changed, type YearBeside } from './beside'

/** Within this share of each other, two years cost about the same. */
const SAME_SHARE = 0.02
const MONTHS_IN_A_YEAR = 12

export function BesideLast({ beside }: { beside: YearBeside }) {
  const { before, months, changed } = beside
  return (
    <section className="hz-wide hz-covered hz-two-years" aria-labelledby="beside">
      <div>
        <h2 id="beside">
          <Title beside={beside} />
        </h2>
        <p className="hz-hint">
          {months === MONTHS_IN_A_YEAR
            ? 'All twelve months of both.'
            : `The same ${months} months of each.`}
        </p>
        <Totals beside={beside} />
      </div>
      {changed.length > 0 && (
        <ul className="hz-bars" aria-label={`What changed most since ${before}`}>
          {changed.map((one) => (
            <Move key={one.categoryId} one={one} most={Math.abs(moveOf(changed[0]!))} />
          ))}
        </ul>
      )}
    </section>
  )
}

function Title({ beside: { year, before, outCents } }: { beside: YearBeside }) {
  const change = outCents.now - outCents.before
  if (Math.abs(change) <= outCents.before * SAME_SHARE)
    return (
      <>
        {year} cost about the same as {before}
      </>
    )
  return (
    <>
      {year} cost{' '}
      <span className={change > 0 ? 'hz-tone-owe' : 'hz-tone-save'}>
        <Money cents={Math.abs(change)} /> {change > 0 ? 'more' : 'less'}
      </span>{' '}
      than {before}
    </>
  )
}

/** Money out and money in, the year before over this one, all on one scale. */
function Totals({ beside: { year, before, inCents, outCents } }: { beside: YearBeside }) {
  const rows = [
    { name: 'Went out', tone: 'owe', ...outCents },
    { name: 'Came in', tone: 'save', ...inCents },
  ]
  const most = Math.max(...rows.flatMap((row) => [row.now, row.before]))
  return (
    <ul className="hz-bars" aria-label={`${before} and ${year} in all`}>
      {rows.flatMap(({ name, tone, ...cents }) =>
        (['before', 'now'] as const).map((which) => (
          <li key={name + which} className={`hz-${which}`}>
            <span>
              {name}, {which === 'now' ? year : before}
            </span>
            <span
              className={`hz-bar hz-${tone}`}
              style={{ width: `${(Math.max(0, cents[which]) / most) * 100}%` }}
              aria-hidden="true"
            />
            <strong>
              <Money cents={cents[which]} />
            </strong>
          </li>
        )),
      )}
    </ul>
  )
}

function Move({ one, most }: { one: Changed; most: number }) {
  const { categoryId, name, nowCents, beforeCents } = one
  const move = moveOf(one)
  const bar = (
    <span
      className={`hz-bar hz-${move > 0 ? 'owe' : 'save'}`}
      style={{ width: `${(Math.abs(move) / most) * 100}%` }}
    />
  )
  return (
    <li>
      <Link to={paths.category(categoryId)}>{name}</Link>
      <span className="hz-both-ways" aria-hidden="true">
        <span>{move < 0 && bar}</span>
        <span>{move > 0 && bar}</span>
      </span>
      <strong>
        <Money cents={move} sign="change" />
      </strong>
      <span className="hz-bar-about">
        <Money cents={nowCents} />, was <Money cents={beforeCents} />
      </span>
    </li>
  )
}
