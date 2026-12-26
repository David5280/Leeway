// At the turn of the year, a line on Home that leads to the year just lived:
// the time looking back helps most with the plans for the next one.

import { Link } from 'react-router-dom'
import { paths } from '../../routes'
import { yearIn, yearTurning } from './year'

export function YearTurn({ today }: { today: string }) {
  const year = yearTurning(today)
  if (year === null) return null
  return (
    <p className="hz-say">
      {year} is {year === yearIn(today) ? 'nearly over' : 'done'}.{' '}
      <Link to={paths.year()} className="hz-link">
        See where every dollar went
      </Link>
    </p>
  )
}
