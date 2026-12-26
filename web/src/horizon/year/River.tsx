// The year as a river: every dollar that came in on the left, parting into
// what was kept and each place it went on the right, each as thick as its
// money. A place opens its category. When more went out than came in, the part
// savings or cards had to cover shows in its own color at the source.

import { Link } from 'react-router-dom'
import { Money } from '../../components/design/Money'
import { useMediaQuery } from '../../lib/useMediaQuery'
import { useWidth } from '../../lib/useWidth'
import { paths } from '../../routes'
import { WIDE } from '../Page'
import { bandsOf, type Band, type YearMoney } from './year'

/** How thick the river is where it starts, and the least a row on the right is tall: a finger's room. */
const SIZE = { wide: { height: 400, row: 46 }, narrow: { height: 300, row: 46 } } as const
/** How wide the block at the source is. */
const SOURCE = 14

interface Place {
  key: string
  name: string
  cents: number
  tone: string
  to: string | null
}

/** What was kept first, then each place the rest went. */
function placesOf({ keptCents, parts }: YearMoney): Place[] {
  const went = parts.map(({ categoryId, name, cents }) => ({
    key: categoryId ?? 'rest',
    name,
    cents,
    tone: categoryId ? 'hz-went' : 'hz-rest',
    to: categoryId && paths.category(categoryId),
  }))
  if (keptCents <= 0) return went
  return [{ key: 'kept', name: 'You kept', cents: keptCents, tone: 'hz-save', to: null }, ...went]
}

export function River({ money }: { money: YearMoney }) {
  const { height, row } = useMediaQuery(WIDE) ? SIZE.wide : SIZE.narrow
  const [measure, width] = useWidth<HTMLDivElement>(180)
  const places = placesOf(money)
  const bands = bandsOf(
    places.map(({ cents }) => cents),
    height,
    row,
  )
  const tall = bands.reduce((sum, band) => sum + band.row, 0)
  const top = bands[0]!.from
  const coveredCents = Math.max(0, -money.keptCents)
  const covered = (coveredCents / Math.max(1, money.outCents)) * height
  return (
    <div className="hz-river">
      <div ref={measure}>
        <svg width="100%" height={tall} viewBox={`0 0 ${width} ${tall}`} aria-hidden="true">
          {bands.map((band, index) => (
            <path key={places[index]!.key} className={places[index]!.tone} d={flow(band, width)} />
          ))}
          <rect y={top} width={SOURCE} height={height - covered} className="hz-save" />
          {covered > 0 && (
            <rect y={top + height - covered} width={SOURCE} height={covered} className="hz-owe" />
          )}
        </svg>
      </div>
      <ul>
        {places.map((place, index) => (
          <li key={place.key} style={{ height: bands[index]!.row }}>
            <PlaceRow place={place} />
          </li>
        ))}
      </ul>
    </div>
  )
}

function PlaceRow({ place: { name, cents, to } }: { place: Place }) {
  const words = (
    <>
      <span>{name}</span>
      <strong>
        <Money cents={cents} />
      </strong>
    </>
  )
  return to ? <Link to={to}>{words}</Link> : <div>{words}</div>
}

/** A band from the source to its row, easing from one height to the other. */
function flow({ from, to, thick }: Band, width: number): string {
  const half = (SOURCE + width) / 2
  return (
    `M${SOURCE} ${from}C${half} ${from} ${half} ${to} ${width} ${to}` +
    `V${to + thick}C${half} ${to + thick} ${half} ${from + thick} ${SOURCE} ${from + thick}Z`
  )
}
