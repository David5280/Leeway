// Everything the owner has and owes, by what the money is for, each group a
// bar on one scale with its accounts under it. An account opens its own page.

import { Link } from 'react-router-dom'
import { useAction } from '../../api/hooks'
import { Money } from '../../components/design/Money'
import { LeavingNote } from '../../components/LeavingNote'
import { paths } from '../../routes'
import { holdingGroups, type HoldingGroup } from './holdings'

export function MadeOf() {
  const { data: accounts } = useAction('list_accounts')
  const groups = holdingGroups(accounts ?? [])
  if (groups.length === 0) return null
  const most = Math.max(...groups.map((group) => group.cents))
  return (
    <section className="hz-block" aria-labelledby="made">
      <h2 id="made">What it’s made of</h2>
      <div className="hz-made-groups">
        {groups.map((group) => (
          <Group key={group.tone} group={group} most={most} />
        ))}
      </div>
      <LeavingNote accounts={accounts ?? []} className="hz-hint" />
      {accounts && accounts.length > 1 && (
        <Link to={paths.compareAccounts()} className="hz-link">
          Look at some of them together
        </Link>
      )}
    </section>
  )
}

function Group({ group, most }: { group: HoldingGroup; most: number }) {
  return (
    <section className={`hz-group hz-${group.tone}`} aria-label={group.title}>
      <h3>
        {group.title}{' '}
        <strong>
          <Money cents={group.cents} />
        </strong>
      </h3>
      <span className="hz-bar" style={{ width: `${(group.cents / most) * 100}%` }} />
      <p className="hz-hint">{group.what}</p>
      <ul>
        {group.holdings.map((one) => (
          <li key={one.id}>
            <Link to={paths.account(one.id)}>
              <span>{one.name}</span>
              <Money cents={one.cents} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
