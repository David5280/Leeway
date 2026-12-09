// Spending's "By tag": what the owner's own labels (vacation, wedding) came to
// in the period on screen, each a bar against the biggest that opens every
// transaction with that tag. Tags cut across categories, so this says what a
// trip or an event cost when no single budget can. It shows nothing until a
// transaction in the period has a tag.

import { Link } from 'react-router-dom'
import type { Budget, Output } from '../../api/client'
import { useAction } from '../../api/hooks'
import { Card } from '../../components/design/Card'
import { Money } from '../../components/design/Money'
import { SectionHead } from '../../components/design/SectionHead'
import { Progress } from '../../components/ui'
import { paths } from '../../routes'
import { shareOf } from '../../widgets/TabVisuals'

/** The most tags drawn; the rest are a tap away in Activity's tag filter. */
const TAGS_SHOWN = 6

type TagTotal = Output<'get_tag_totals'>[number]

export function TagsCard({ budget }: { budget: Budget }) {
  const { start, end } = budget.period
  const totals = useAction('get_tag_totals', { start, end }).data ?? []
  // Only tags that something went out under: a tag of refunds alone has no bar.
  const tags = totals.filter((tag) => tag.spentCents > 0).slice(0, TAGS_SHOWN)
  const top = tags[0]
  if (!top) return null
  // Capped, as tagged money out can include what the budget does not count as spending.
  const share = Math.min(100, Math.round(shareOf(top.spentCents, budget.totals.spentCents)))
  const charges = top.count === 1 ? '1 transaction' : `${top.count} transactions`
  return (
    <Card static="list" label="By tag" className="stack-sm">
      <SectionHead icon="tag" title="By tag" />
      <p style={{ fontSize: 14 }}>
        <strong>{top.tag}</strong> came to <Money cents={top.spentCents} /> over {charges}, {share}%
        of all spending.
      </p>
      <TagRows tags={tags} />
    </Card>
  )
}

/** One row a tag, the most spent first, each opening its transactions. */
function TagRows({ tags }: { tags: TagTotal[] }) {
  const most = tags[0]!.spentCents
  return (
    <ul className="tag-rows">
      {tags.map((one) => (
        <li key={one.tag}>
          <Link
            className="stack-sm merchant-row tag-row"
            to={paths.activity({ tag: one.tag, range: 'all' })}
          >
            <span className="row-between">
              <span className="ellipsis">{one.tag}</span>
              <Money cents={one.spentCents} />
            </span>
            {/* The amount beside the name says it; the bar is only its size. */}
            <Progress percent={(one.spentCents / most) * 100} decorative />
          </Link>
        </li>
      ))}
    </ul>
  )
}
