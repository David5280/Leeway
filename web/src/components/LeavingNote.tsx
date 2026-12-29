// Why an account counts for less here than its bank shows: money that has
// already reached another account, like a card payment the bank has not taken
// out of the balance yet. One wording for both looks, each in its own class.

import type { Account } from '../api/client'
import { isCounted } from '../lib/accounts'
import { Money } from './design/Money'

export function LeavingNote({
  accounts,
  className,
}: {
  accounts: readonly Account[]
  className: string
}) {
  const leaving = accounts.filter((one) => isCounted(one) && one.leavingCents > 0)
  return leaving.map(({ id, name, leavingCents }) => (
    <p key={id} className={className}>
      {name} leaves out <Money cents={leavingCents} /> that has already reached another account.
      Your bank shows it a day or two longer.
    </p>
  ))
}
