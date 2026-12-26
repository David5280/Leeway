// Where a stretch's money went, category by category, each beside what as
// many days usually cost. One opens to try spending less there, and what
// that would do for everything else.

import { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { periodLabel } from '../../lib/format'
import { paths } from '../../routes'
import type { Horizon } from '../outcome'
import { Trim } from './Trim'
import { categoryRows, lengthOf, moneyBack, type CategoryRow, type SpendingLately } from './view'

const TONE = { everyday: 'hz-everyday', fun: 'hz-fun', unsorted: 'hz-bills' } as const
/** Listed before the rest are asked for. */
const FIRST = 6

export function Categories({
  lately,
  stretch: at,
  horizon,
}: {
  lately: SpendingLately
  /** The stretch looked at, by its place. */
  stretch: number
  horizon: Horizon | undefined
}) {
  const { settings } = useApp()
  const [all, setAll] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const rows = categoryRows(lately, at)
  const stretch = lately.stretches[at]!
  const backCents = moneyBack(lately, at)
  const longest = Math.max(1, ...rows.flatMap((row) => [row.cents, row.usualCents ?? 0]))
  const knowsUsual = rows.some((row) => row.usualCents !== null)
  const more = rows.length - FIRST
  return (
    <section className="hz-block" aria-labelledby="where">
      <h2 id="where">Where it went, {periodLabel(stretch.start, stretch.end, settings.locale)}</h2>
      {rows.length === 0 && <p className="hz-hint">Nothing spent yet.</p>}
      {knowsUsual && (
        <p className="hz-hint">The mark on each bar is what these days usually cost you.</p>
      )}
      <ul className="hz-categories">
        {rows.slice(0, all ? undefined : FIRST).map((row) => {
          const { categoryId } = row
          return (
            <Category
              key={categoryId}
              row={row}
              longest={longest}
              open={categoryId !== null && open === categoryId}
              onOpen={
                categoryId === null ? null : () => setOpen(open === categoryId ? null : categoryId)
              }
            >
              {categoryId !== null && (
                <>
                  <Trim
                    key={categoryId}
                    categoryId={categoryId}
                    usual={
                      lately.categories.find((one) => one.categoryId === categoryId)!.usualCents
                    }
                    days={lengthOf(lately.stretches.at(-1)!)}
                    horizon={horizon}
                  />
                  <Link to={paths.category(categoryId)} className="hz-link">
                    Everything about {row.name}
                  </Link>
                </>
              )}
            </Category>
          )
        })}
      </ul>
      {!all && more > 0 && (
        <button type="button" className="hz-more" onClick={() => setAll(true)}>
          Show {more} more
        </button>
      )}
      {backCents > 0 && (
        <p className="hz-hint">
          You also got <Money cents={backCents} /> back for things bought before.
        </p>
      )}
    </section>
  )
}

/** One category's bar and amount; pressing it opens what is inside. */
function Category({
  row,
  longest,
  open,
  onOpen,
  children,
}: {
  row: CategoryRow
  longest: number
  open: boolean
  /** Null where there is nothing to open: spending not sorted yet. */
  onOpen: (() => void) | null
  children: React.ReactNode
}) {
  const details = useId()
  const line = <CategoryLine row={row} longest={longest} />
  return (
    <li className={TONE[row.job]}>
      {onOpen ? (
        <button
          type="button"
          className="hz-category"
          aria-expanded={open}
          aria-controls={details}
          onClick={onOpen}
        >
          {line}
        </button>
      ) : (
        <Link to={paths.activity({ category: 'uncategorized' })} className="hz-category">
          {line}
        </Link>
      )}
      <div id={details} hidden={!open}>
        {open && children}
      </div>
    </li>
  )
}

const percent = (cents: number, longest: number) => `${(cents / longest) * 100}%`

function CategoryLine({ row, longest }: { row: CategoryRow; longest: number }) {
  const { name, cents, usualCents, extraCents } = row
  return (
    <>
      <span className="hz-category-name">{name}</span>
      <strong>
        <Money cents={cents} />
      </strong>
      <span className="hz-gauge" aria-hidden="true">
        <span className="hz-bar" style={{ width: percent(cents, longest) }} />
        {usualCents !== null && usualCents > 0 && (
          <span className="hz-usual" style={{ left: percent(usualCents, longest) }} />
        )}
      </span>
      <small className={extraCents > 0 ? 'hz-tone-owe' : undefined}>
        <AgainstUsual row={row} />
      </small>
    </>
  )
}

/** How a category compares with its usual, in words. */
function AgainstUsual({ row: { cents, usualCents, extraCents } }: { row: CategoryRow }) {
  if (usualCents === null) return null
  if (usualCents === 0) return 'Not a usual one'
  if (extraCents > 0) {
    return (
      <>
        <Money cents={extraCents} /> above usual
      </>
    )
  }
  return (
    <>
      <Money cents={usualCents - cents} /> below usual
    </>
  )
}
