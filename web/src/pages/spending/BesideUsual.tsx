// Spending's "Against your usual": what the days so far came to beside what as
// many days usually cost, in all and category by category, each bar with a
// mark where usual stands. The lead above has already said where the money
// went, so this says whether that is like the owner. A row opens its category.

import { Link } from 'react-router-dom'
import type { Budget } from '../../api/client'
import { AgainstUsual } from '../../components/AgainstUsual'
import { Card } from '../../components/design/Card'
import { Money } from '../../components/design/Money'
import { SectionHead } from '../../components/design/SectionHead'
import { Progress } from '../../components/ui'
import type { CategoryRow, SoFar } from '../../lib/againstUsual'
import { QUIET } from '../../lib/spendingLimit'
import { paths } from '../../routes'

/** Closer to usual than this is about usual. */
const SAME_CENTS = 500

export function BesideUsual({ soFar, budget }: { soFar: SoFar; budget: Budget }) {
  const { rows } = soFar
  const colors = new Map(budget.categories.map((one) => [one.categoryId, one.color]))
  const longest = Math.max(...rows.flatMap((row) => [row.cents, row.usualCents ?? 0]))
  return (
    <Card static="list" label="Against your usual" className="stack-sm">
      <SectionHead icon="pace" title="Against your usual" />
      <p>
        <InAll soFar={soFar} />
      </p>
      <ul className="tag-rows">
        {rows.map((row) => (
          <li key={row.categoryId ?? 'unsorted'}>
            <Row row={row} longest={longest} color={colors.get(row.categoryId ?? '') ?? QUIET} />
          </li>
        ))}
      </ul>
      <span className="small muted">The mark on each bar is what these days usually cost you.</span>
    </Card>
  )
}

/** The days so far in all: "$540 in 5 days, $65 less than usual." */
function InAll({ soFar: { days, spentCents, usualCents } }: { soFar: SoFar }) {
  const over = spentCents - usualCents
  return (
    <>
      <Money cents={spentCents} /> in {days} days,{' '}
      {Math.abs(over) < SAME_CENTS ? (
        <b>about your usual</b>
      ) : (
        <b className={over > 0 ? 'warn' : 'good'}>
          <Money cents={Math.abs(over)} /> {over > 0 ? 'more' : 'less'} than usual
        </b>
      )}
      .
    </>
  )
}

function Row({ row, longest, color }: { row: CategoryRow; longest: number; color: string }) {
  const { categoryId, name, cents, usualCents, extraCents } = row
  const wide = (amount: number) => (amount / longest) * 100
  return (
    <Link
      className="stack-sm merchant-row tag-row"
      to={
        categoryId === null
          ? paths.activity({ category: 'uncategorized' })
          : paths.category(categoryId)
      }
    >
      <span className="row-between">
        <span className="ellipsis">{name}</span>
        <Money cents={cents} />
      </span>
      {/* The words say what the bar and its mark show. */}
      <Progress
        percent={wide(cents)}
        marker={usualCents ? wide(usualCents) : null}
        color={color}
        decorative
      />
      <span className={`small ${extraCents > 0 ? 'warn' : 'muted'}`}>
        <AgainstUsual row={row} />
      </span>
    </Link>
  )
}
