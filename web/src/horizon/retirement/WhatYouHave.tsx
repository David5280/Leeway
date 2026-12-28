// What is put away for retirement today, first on the page: the balance in
// the largest words, then each account with how it has grown since money went
// in and what it holds as bars on one scale. An account opens its own page. Not there without one.

import { Link } from 'react-router-dom'
import { Money } from '../../components/design/Money'
import { GrowthChart } from '../../components/GrowthChart'
import { GrowthLine } from '../../components/GrowthLine'
import { useApp } from '../../lib/app'
import { fundName } from '../../lib/fundName'
import { holdingGain, type Held, type Holding } from '../../lib/investmentGrowth'
import { percentText, shareText } from '../../lib/money'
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

/** An account's name, with its own balance unless it is all there is, over how it has grown and what it holds. */
function OneAccount({
  account: { id, name, note, cents, held },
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
      {note && <p className="hz-hint">{note}</p>}
      {held?.growth && (
        <>
          <p className="hz-why">
            <GrowthLine growth={held.growth} />
          </p>
          <GrowthChart accountId={id} growth={held.growth} />
        </>
      )}
      {held && (
        <ul className="hz-bars">
          {held.holdings.map((holding) => (
            <OneHolding key={holding.securityId} holding={holding} held={held} />
          ))}
        </ul>
      )}
    </>
  )
}

function OneHolding({ holding, held }: { holding: Holding; held: Held }) {
  const { locale } = useApp().settings
  const { name, ticker, valueCents } = holding
  const part = held.valueCents > 0 ? valueCents / held.valueCents : 0
  const gain = holdingGain(held, holding)
  return (
    <li className="hz-save">
      <span>{fundName(name)}</span>
      <span className="hz-bar" style={{ width: `${part * 100}%` }} aria-hidden="true" />
      <strong>
        <Money cents={valueCents} />
      </strong>
      <span className="hz-bar-about">
        {[ticker, `${shareText(part)} of this account`].filter(Boolean).join(' · ')}
        {gain && (
          <>
            {' · '}
            {gain.cents < 0 ? 'down' : 'up'}{' '}
            <span className={gain.cents < 0 ? undefined : 'hz-tone-save'}>
              <Money cents={Math.abs(gain.cents)} />
              {gain.percent !== null && ` (${percentText(Math.abs(gain.percent), locale)})`}
            </span>
          </>
        )}
      </span>
    </li>
  )
}
