// What the owner's own labels came to over the days shown, like a trip or a
// wedding, whose cost no single category can tell. Each opens its purchases.
// Shows nothing until something in those days has a tag.

import { Link } from 'react-router-dom'
import { useAction } from '../../api/hooks'
import { Money } from '../../components/design/Money'
import type { IsoDate } from '../../lib/dates'
import { paths } from '../../routes'

/** The most listed; the rest are in Activity's own list of tags. */
const LISTED = 6

export function Tags({ start, end }: { start: IsoDate; end: IsoDate }) {
  const { data } = useAction('get_tag_totals', { start, end })
  // A tag of refunds alone has nothing to draw.
  const tags = (data ?? []).filter((tag) => tag.spentCents > 0).slice(0, LISTED)
  if (tags.length === 0) return null
  const most = tags[0]!.spentCents
  return (
    <section className="hz-block" aria-labelledby="tags">
      <h2 id="tags">By your tags</h2>
      <ul className="hz-categories hz-tags">
        {tags.map((one) => (
          <li key={one.tag} className="hz-everyday">
            <Link to={paths.activity({ tag: one.tag, range: 'all' })} className="hz-category">
              <span className="hz-category-name">{one.tag}</span>
              <strong>
                <Money cents={one.spentCents} />
              </strong>
              <span className="hz-gauge" aria-hidden="true">
                <span className="hz-bar" style={{ width: `${(one.spentCents / most) * 100}%` }} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
