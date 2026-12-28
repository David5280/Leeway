// On an investment or retirement account's page, what its bank says it holds:
// how it has grown since money went in (or the gain on what was paid), the
// owner's words on where the money came from, each holding with its share and
// gain, and the last year's dividends, money put in and fees with the latest
// activity.
// Read only, since the bank sets these. Until a login shares them, the page
// asks for the one reconnect that does.

import { useState } from 'react'
import { beyondHoldings } from '../../../../server/src/domain/investments/summary'
import type { Account } from '../../api/client'
import { useAction } from '../../api/hooks'
import { ShareDetailsPrompt } from '../../components/bank/ShareDetailsPrompt'
import { Card } from '../../components/design/Card'
import { Money } from '../../components/design/Money'
import { SectionHead } from '../../components/design/SectionHead'
import { GrowthChart } from '../../components/GrowthChart'
import { GrowthLine } from '../../components/GrowthLine'
import { useApp } from '../../lib/app'
import { shortDate } from '../../lib/format'
import { fundName } from '../../lib/fundName'
import { holdingGain, type Held, type Holding } from '../../lib/investmentGrowth'
import { percentText, shareText } from '../../lib/money'
import { AccountNote } from './AccountNote'

type Activity = Held['recent'][number]

/** How many holdings show before "Show all". */
export const HOLDINGS_SHOWN = 5

/** How many of the latest trades the year card lists. */
const ACTIVITY_SHOWN = 4

/** Each kind of trade or cash entry as a short label. */
const KIND_LABELS: Record<Activity['kind'], string> = {
  buy: 'Bought',
  sell: 'Sold',
  dividend: 'Dividend',
  interest: 'Interest',
  contribution: 'Put in',
  withdrawal: 'Taken out',
  fee: 'Fee',
  transfer: 'Transfer',
  other: 'Other',
}

export function HoldingsCards({ account }: { account: Account }) {
  const investments = useAction('get_investments', { accountId: account.id })
  const held = investments.data?.accounts[0]
  if (!held) {
    // Nothing kept yet: the bank may be waiting on the owner's OK.
    return investments.data ? (
      <ShareDetailsPrompt detail="investments" connectionIds={[account.connectionId]} />
    ) : null
  }
  return (
    <>
      <HoldingsCard held={held} account={account} />
      <YearCard held={held} />
    </>
  )
}

/** The lead line: up or down on what was paid, and any holding left out for want of a cost. */
function GainLine({ gain }: { gain: Held['gain'] }) {
  if (!gain) return <p className="small muted">Your bank doesn't say what was paid for these.</p>
  const percent = gain.percent === null ? '' : ` (${Math.abs(gain.percent)}%)`
  return (
    <p style={{ fontSize: 17 }}>
      {gain.gainCents < 0 ? 'Down ' : 'Up '}
      <Money
        cents={Math.abs(gain.gainCents)}
        tone={gain.gainCents < 0 ? 'neutral' : 'in'}
        className="mid-number"
      />
      {percent} on what you paid
      {gain.unknownCost > 0 && (
        <span className="small muted"> ({gain.unknownCost} without a cost left out)</span>
      )}
    </p>
  )
}

/** Its growth since money went in, drawn; the gain on what was paid while its trades don't say that. */
function HowItDid({ held }: { held: Held }) {
  if (!held.growth) return <GainLine gain={held.gain} />
  return (
    <>
      <p>
        <GrowthLine growth={held.growth} />
      </p>
      <GrowthChart accountId={held.accountId} growth={held.growth} />
    </>
  )
}

/** Why the holdings and the balance above them are apart; nothing while they agree. */
function OlderPrices({ held }: { held: Held }) {
  const beyondCents = beyondHoldings(held)
  if (beyondCents === 0) return null
  return (
    <p className="small muted">
      These add up to <Money cents={Math.abs(beyondCents)} /> {beyondCents > 0 ? 'less' : 'more'}{' '}
      than the balance. A bank’s prices for each can be a few days older, so go by the balance.
    </p>
  )
}

function HoldingsCard({ held, account }: { held: Held; account: Account }) {
  const [showingAll, setShowingAll] = useState(false)
  const shown = showingAll ? held.holdings : held.holdings.slice(0, HOLDINGS_SHOWN)
  const more = held.holdings.length - HOLDINGS_SHOWN
  return (
    <Card static="list" label="Holdings" className="stack-sm">
      <SectionHead icon="growth" title="Holdings" />
      <AccountNote account={account} />
      <HowItDid held={held} />
      {shown.map((holding) => (
        <HoldingRow key={holding.securityId} holding={holding} held={held} />
      ))}
      {more > 0 && (
        <button
          type="button"
          className="linkbtn small"
          aria-expanded={showingAll}
          onClick={() => setShowingAll(!showingAll)}
        >
          {showingAll ? 'Show fewer' : `Show ${more} more`}
        </button>
      )}
      <OlderPrices held={held} />
    </Card>
  )
}

/** A holding: its name, ticker and share of the account, then its value and what it has made. */
export function HoldingRow({ holding, held }: { holding: Holding; held: Held }) {
  const { locale } = useApp().settings
  const share = shareText(held.valueCents > 0 ? holding.valueCents / held.valueCents : 0)
  const about = [holding.ticker, `${share} of this account`].filter(Boolean).join(' · ')
  const gain = holdingGain(held, holding)
  return (
    <div className="list-row">
      <span className="grow stack-sm" style={{ gap: 0 }}>
        <span>{fundName(holding.name)}</span>
        <span className="small muted">{about}</span>
      </span>
      <span className="stack-sm" style={{ gap: 0, textAlign: 'right' }}>
        <Money cents={holding.valueCents} />
        {gain && (
          <span className="small">
            <Money cents={gain.cents} sign="change" tone={gain.cents < 0 ? 'neutral' : 'in'} />
            {gain.percent !== null && (
              <span className="muted"> {percentText(Math.abs(gain.percent), locale)}</span>
            )}
          </span>
        )}
      </span>
    </div>
  )
}

/** The last year in three figures, then the latest buys, sales and dividends. */
function YearCard({ held }: { held: Held }) {
  const { settings } = useApp()
  const { incomeCents, addedCents, feesCents } = held.year
  return (
    <Card static="list" label="Last 12 months" className="stack-sm">
      <SectionHead icon="moneyIn" title="Last 12 months" />
      <dl className="facts">
        <div>
          <dt>Dividends and interest</dt>
          <dd>
            <Money cents={incomeCents} sign="change" tone={incomeCents > 0 ? 'in' : 'neutral'} />
          </dd>
        </div>
        <div>
          <dt>{addedCents < 0 ? 'Taken out' : 'Put in'}</dt>
          <dd>
            <Money cents={Math.abs(addedCents)} />
          </dd>
        </div>
        <div>
          <dt>Fees</dt>
          <dd>
            <Money cents={feesCents} precision="cents" />
          </dd>
        </div>
      </dl>
      {held.recent.slice(0, ACTIVITY_SHOWN).map((entry, index) => (
        <div key={`${entry.date}-${index}`} className="list-row">
          <span className="grow stack-sm" style={{ gap: 0 }}>
            <span>
              {KIND_LABELS[entry.kind]}
              {entry.securityName ? ` ${entry.ticker ?? entry.securityName}` : ''}
            </span>
            <span className="small muted">{shortDate(entry.date, settings.locale)}</span>
          </span>
          {/* Cash in reads "+" and green; a buy only moves cash into a holding, so it stays plain. */}
          <Money cents={entry.amountCents} sign="transaction" precision="cents" />
        </div>
      ))}
    </Card>
  )
}
