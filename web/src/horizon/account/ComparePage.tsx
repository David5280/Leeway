// Compare accounts in the new look: what the ones ticked come to together, or
// every account until one is, then the tick boxes and what went in and out of
// them, from the very parts the current page has.

import { useAction } from '../../api/hooks'
import { Money } from '../../components/design/Money'
import { Shell } from '../../components/Shell'
import { combine } from '../../lib/accountCards'
import { activePick, isShared } from '../../lib/accounts'
import { useApp } from '../../lib/app'
import { ComparePicker } from '../../pages/accounts/ComparePicker'
import { paths } from '../../routes'
import { Back } from '../Back'
import '../horizon.css'

export function ComparePage() {
  return (
    <Shell>
      <div className="hz">
        <Back to={paths.home()} label="Home" />
        <Together />
      </div>
      <ComparePicker />
    </Shell>
  )
}

/** The page's answer; the tick boxes under it say so when the accounts cannot be read. */
function Together() {
  const { settings } = useApp()
  const shared = (useAction('list_accounts').data ?? []).filter(isShared)
  const picked = activePick(settings.accountSelection, shared)
  const counted = picked.length > 0 ? shared.filter(({ id }) => picked.includes(id)) : shared
  // Loading, or with nothing to compare, which the part under it explains.
  if (shared.length < 2) {
    return (
      <header className="hz-headline">
        <h1>Compare accounts</h1>
      </header>
    )
  }
  const { ownedCents, owedCents, netCents } = combine(counted)
  return (
    <header className="hz-headline">
      <h1>
        {subjectOf(
          counted.map(({ name }) => name),
          picked.length > 0,
        )}{' '}
        <span className={netCents < 0 ? 'hz-tone-owe' : 'hz-tone-save'}>
          <Money cents={netCents} />
        </span>
      </h1>
      {ownedCents > 0 && owedCents > 0 && (
        <p className="hz-why">
          They hold <Money cents={ownedCents} /> and owe <Money cents={owedCents} />.
        </p>
      )}
    </header>
  )
}

/** "Everyday and Travel card come to", up to the amount. */
function subjectOf(names: string[], picked: boolean): string {
  if (!picked) return `Your ${names.length} accounts come to`
  if (names.length === 1) return `${names[0]} comes to`
  if (names.length === 2) return `${names[0]} and ${names[1]} come to`
  return `These ${names.length} accounts come to`
}
