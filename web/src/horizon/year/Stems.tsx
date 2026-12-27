// The drawing of a year's big things (BigThings.tsx): a stem for each over the
// months, the tallest one named.

import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { shortMonth } from '../../lib/format'
import { labelEvery, shortened, textWidth } from '../picture/scale'
import { acrossYear, biggest, type BigThing } from './bigStems'

/** Room over the tallest stem for its name, and under the line for the months. */
const ABOVE = 24
const BELOW = 24
const STEM = 5
/** The most of the width the tallest one's name may take. */
const NAME_SHARE = 0.6

export function Stems({
  year,
  things,
  picked,
  width,
  height,
}: {
  year: number
  things: BigThing[]
  picked: number | null
  width: number
  height: number
}) {
  const { settings, money } = useApp()
  const tallest = biggest(things)[0]!
  const baseline = height - BELOW
  const tall = (cents: number) => (cents / tallest.amountCents) * (baseline - ABOVE)
  const across = (date: string) => acrossYear(date, year, width)
  const months = Array.from(
    { length: 12 },
    (_, at) => `${year}-${String(at + 1).padStart(2, '0')}-01`,
  )
  const names = months.map((month) => shortMonth(month, settings.locale))
  const every = labelEvery(names, months.map(across))
  const amountWidth = textWidth(` ${money(tallest.amountCents)}`)
  const name = shortened(tallest.name, width * NAME_SHARE - amountWidth)
  // Kept inside the drawing on both sides.
  const room = width - textWidth(name) - amountWidth
  const nameAt = Math.max(0, Math.min(across(tallest.date) - STEM / 2, room))
  return (
    <>
      {things.map(({ id, date, amountCents }, index) => (
        <rect
          key={id}
          x={across(date) - STEM / 2}
          y={baseline - tall(amountCents)}
          width={STEM}
          height={tall(amountCents)}
          rx={STEM / 2}
          className={`hz-layer hz-everyday${picked !== null && picked !== index ? ' hz-dimmed' : ''}`}
        />
      ))}
      <line x1={0} x2={width} y1={baseline} y2={baseline} className="hz-baseline" />
      <text x={nameAt} y={ABOVE - 8}>
        {name} <Money as="tspan" cents={tallest.amountCents} className="hz-strong" />
      </text>
      {months.map(
        (month, at) =>
          at % every === 0 &&
          across(month) + textWidth(names[at]!) <= width && (
            <text key={month} x={across(month)} y={height - 5}>
              {names[at]}
            </text>
          ),
      )}
    </>
  )
}
