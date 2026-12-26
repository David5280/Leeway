// "What if I spent less here?": a slider from none to all of what a category
// usually takes in a month, and what the freed money does to the debt, the
// owner's list and retirement. Only a look, until they press to make it the budget.

import { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { paths } from '../../routes'
import type { Horizon } from '../outcome'
import { BudgetHere } from './BudgetHere'
import { Freed } from './Freed'
import { aMonth } from './trim'
import type { CategoryRow } from './view'

/** The slider moves by this much a month. */
const STEP_CENTS = 500

export function Trim({
  row,
  usual,
  days,
  horizon,
}: {
  row: Pick<CategoryRow, 'categoryId' | 'name'>
  /** What it usually takes over `days`; null when that is not known. */
  usual: number | null
  days: number
  horizon: Horizon | undefined
}) {
  const [lessCents, setLess] = useState(0)
  const { money } = useApp()
  const label = useId()
  const usualMonthCents = usual === null ? 0 : aMonth(usual, days)
  const most = Math.floor(usualMonthCents / STEP_CENTS) * STEP_CENTS
  return (
    <div className="hz-trim">
      {most > 0 && horizon?.ahead && (
        <>
          <label id={label}>
            It usually takes <Money cents={usualMonthCents} /> a month. Try spending less:
            <input
              type="range"
              min={0}
              max={most}
              step={STEP_CENTS}
              value={lessCents}
              aria-valuetext={`${money(lessCents)} less a month`}
              onChange={(event) => setLess(Number(event.target.value))}
            />
          </label>
          <p aria-live="polite">
            {lessCents === 0 ? (
              'Slide it to see what the money could do instead.'
            ) : (
              <Freed horizon={horizon} monthlyCents={lessCents} />
            )}
          </p>
        </>
      )}
      <BudgetHere
        categoryId={row.categoryId!}
        triedCents={lessCents > 0 ? usualMonthCents - lessCents : null}
      />
      <Link to={paths.category(row.categoryId!)} className="hz-link">
        Everything about {row.name}
      </Link>
    </div>
  )
}
