// What is put away for retirement today, first on the page: the balance in
// the largest words, then each account with what it holds as bars on one
// scale. An account opens its own page. Not there without one.

import { Link } from 'react-router-dom'
import { Money } from '../../components/design/Money'
import { fundName } from '../../lib/fundName'
import { shareText } from '../../lib/money'
import { useRetirementAccounts, type RetirementAccount } from '../../lib/retirementAccounts'
import { paths } from '../../routes'

export function WhatYouHave() {
  const accounts = useRetirementAccounts()
  if (accounts.length === 0) return null
  return (
    <section className="hz-have" aria-labelledby="have">
      <h2 id="have">You have for retirement</h2>
      <strong className="hz-have-total">
        <Money cents={accounts.reduce((sum, account) => sum + account.cents, 0)} />
      </strong>
      {accounts.map((account) => (
        <OneAccount key={account.id} account={account} alone={accounts.length === 1} />
      ))}
    </section>
  )
}

/** An account's name, with its own balance unless it is all there is, over what it holds. */
function OneAccount({
  account: { id, name, cents, held },
  alone,
}: {
  account: RetirementAccount
  alone: boolean
}) {
  return (
    <>
      <Link to={paths.account(id)} className="hz-link">
        <span>
          {name}
          {!alone && (
            <>
              , <Money cents={cents} />
            </>
          )}
        </span>
      </Link>
      {held && (
        <ul className="hz-bars">
          {held.holdings.map((holding) => (
            <Holding key={holding.securityId} holding={holding} totalCents={held.valueCents} />
          ))}
        </ul>
      )}
    </>
  )
}

function Holding({
  holding: { name, ticker, valueCents, gainCents },
  totalCents,
}: {
  holding: NonNullable<RetirementAccount['held']>['holdings'][number]
  totalCents: number
}) {
  const part = totalCents > 0 ? valueCents / totalCents : 0
  return (
    <li className="hz-save">
      <span>{fundName(name)}</span>
      <span className="hz-bar" style={{ width: `${part * 100}%` }} aria-hidden="true" />
      <strong>
        <Money cents={valueCents} />
      </strong>
      <span className="hz-bar-about">
        {[ticker, `${shareText(part)} of this account`].filter(Boolean).join(' · ')}
        {gainCents !== null && (
          <>
            {' · '}
            {gainCents < 0 ? 'down' : 'up'}{' '}
            <span className={gainCents < 0 ? undefined : 'hz-tone-save'}>
              <Money cents={Math.abs(gainCents)} />
            </span>
          </>
        )}
      </span>
    </li>
  )
}
