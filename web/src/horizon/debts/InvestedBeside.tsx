// "Your investments beside your debt": money invested outside retirement, and
// what the same money does paid to the debt instead: what it saves on the
// budgets next to what it might earn by the time the debt is gone, then the
// same if spending stays as it is. Only a look, with a
// slider so some of it can stay. Not there when the debt charges too little
// for it to matter, or for an owner who chose to pay only the minimums.

import { useId, useState, type ReactNode } from 'react'
import {
  sellToPay,
  worthSelling,
  type SoldToPay,
} from '../../../../server/src/domain/horizon/sellToPay'
import type { Band } from '../../../../server/src/domain/retirement/projection'
import type { Output } from '../../api/client'
import { useAction } from '../../api/hooks'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { lossTaxWords } from '../../lib/saleTax'
import { monthsWords } from '../Moved'
import type { Horizon } from '../outcome'
import { useDoneDate } from '../../lib/useDoneDate'
import { useSay } from '../../lib/useSay'

/** The slider moves in this many steps, to the dollar. */
const STEPS = 20

export function InvestedBeside({ horizon: { today, ahead } }: { horizon: Horizon }) {
  const { data } = useAction('get_invested_beside_debt')
  const doneDate = useDoneDate(today)
  const [chosen, setChosen] = useState<number | null>(null)
  if (!data?.paid || !ahead || ahead.facts.minimumsOnly) return null
  const { paid: all, returnPercent } = data
  if (!worthSelling(all)) return null
  const shown = sellToPay(ahead, chosen ?? all.paidCents, returnPercent)
  return (
    <section className="hz-wide hz-lately" aria-labelledby="invested">
      <div>
        <h2 id="invested">Your investments beside your debt</h2>
        <p className="hz-lately-said">
          <strong>Your debt costs more than they might earn</strong>
        </p>
        <p aria-live="polite">
          {shown ? <Does paid={shown} doneDate={doneDate} /> : 'All of it stays invested.'}
        </p>
        <Amount cents={shown?.paidCents ?? 0} mostCents={all.paidCents} onChoose={setChosen}>
          <Tax sale={data} /> Retirement, health and college accounts are left out, as taking money
          out of those costs you. Keeping some because you enjoy it is fine too.
        </Amount>
      </div>
      <SideBySide all={all} shown={shown} until={doneDate(all.months)} />
    </section>
  )
}

function Amount({
  cents,
  mostCents,
  onChoose,
  children,
}: {
  cents: number
  mostCents: number
  onChoose: (cents: number) => void
  children: ReactNode
}) {
  const { money } = useApp()
  const label = useId()
  return (
    <div className="hz-slide">
      <label id={label}>
        Sell{' '}
        <strong>
          <Money cents={cents} />
        </strong>{' '}
        and pay it to your debt
        <input
          type="range"
          min={0}
          max={mostCents}
          step={mostCents / STEPS}
          value={cents}
          aria-valuetext={money(cents)}
          onChange={(event) => onChoose(Math.round(Number(event.target.value)))}
        />
      </label>
      <p className="hz-hint">{children}</p>
    </div>
  )
}

/** What paying it does, against leaving it invested. */
function Does({ paid, doneDate }: { paid: SoldToPay; doneDate: (months: number) => string }) {
  const sooner = paid.months - paid.monthsPaid
  return (
    <>
      Paid to your debt, this saves about{' '}
      <strong className="hz-tone-save">
        <Money cents={paid.savesCents} />
      </strong>{' '}
      in interest if you keep to your budgets. Left invested that long, it might earn{' '}
      <Range of={paid.grows} />.
      {sooner > 0 && (
        <>
          {' '}
          Your debt is gone in <strong>{doneDate(paid.monthsPaid)}</strong>, {monthsWords(sooner)}{' '}
          sooner.
        </>
      )}
      {paid.asUsual && (
        <>
          {' '}
          If spending stays as it is, the debt lasts until {doneDate(paid.asUsual.months)}, so it
          saves about <Money cents={paid.asUsual.savesCents} />, beside{' '}
          <Range of={paid.asUsual.grows} /> left invested.
        </>
      )}
    </>
  )
}

const Range = ({ of: { low, high } }: { of: Band }) => (
  <>
    <Money cents={low} /> to <Money cents={high} />
  </>
)

/** What a sale can mean at tax time, by whether it is up or down on what was paid. */
function Tax({ sale }: { sale: Output<'get_invested_beside_debt'> }) {
  const { date } = useSay()
  const { gainCents } = sale
  if (!gainCents) return <>Selling something that went up can bring tax, not counted here.</>
  if (gainCents < 0) {
    return (
      <>
        All of it is down <Money cents={-gainCents} /> on what you paid. {lossTaxWords(sale, date)}
      </>
    )
  }
  return (
    <>
      All of it is up <Money cents={gainCents} /> on what you paid, which can be taxed when you
      sell: not counted here.
    </>
  )
}

/** Both as bars on one scale, which stays put while the slider moves. */
function SideBySide({
  all,
  shown,
  until,
}: {
  all: SoldToPay
  shown: SoldToPay | null
  until: string
}) {
  const wide = (cents: number) => ({ width: `${(Math.max(0, cents) / all.savesCents) * 100}%` })
  const { savesCents, grows } = shown ?? { savesCents: 0, grows: { low: 0, mid: 0, high: 0 } }
  return (
    <div>
      <p className="hz-hint">
        What the same money does by {until}, when your debt is gone on your budgets.
      </p>
      <ul className="hz-side">
        <li>
          <span>Paid to your debt</span>
          <strong>
            <Money cents={savesCents} />
          </strong>
          <span className="hz-bar hz-save" style={wide(savesCents)} aria-hidden="true" />
          <small>Interest you never pay, whatever the market does.</small>
        </li>
        <li>
          <span>Left invested</span>
          <strong>
            <Range of={grows} />
          </strong>
          <span className="hz-lasting hz-save" aria-hidden="true">
            <span className="hz-bar" style={wide(grows.low)} />
            <span className="hz-bar hz-longer" style={wide(grows.high - Math.max(0, grows.low))} />
          </span>
          <small>A guess: it could also lose money. The faint part is the good years.</small>
        </li>
      </ul>
    </div>
  )
}
