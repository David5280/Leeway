// "What a lower rate would save": the debt as it is beside the same debt moved
// to a card or a loan that charges less, paying the same each month. A few
// kinds of offer to look at, and three boxes for one the owner really has.
// Shows only where the interest is worth the trouble.

import { useId, useState, type ReactNode } from 'react'
import {
  moveDebt,
  type DebtCost,
  type MovedDebt,
} from '../../../../server/src/domain/horizon/moveDebt'
import { plural } from '../../../../server/src/lib/words'
import { Money } from '../../components/design/Money'
import type { Horizon } from '../outcome'
import { EXAMPLES, isExample, offerOf, type OfferText } from './offer'

/** Less interest than this is not worth moving a debt for. */
const WORTH_IT_CENTS = 5_000

export function CheaperRate({ horizon: { ahead } }: { horizon: Horizon }) {
  const [typed, setTyped] = useState<OfferText>(EXAMPLES[0]!)
  const compare = (text: OfferText) => {
    const offer = offerOf(text)
    return ahead && offer && moveDebt(ahead.facts, ahead.choice, offer)
  }
  const first = compare(EXAMPLES[0]!)
  if (!first || first.stay.costCents < WORTH_IT_CENTS) return null
  const shown = compare(typed)
  return (
    <section className="hz-wide" aria-labelledby="cheaper">
      <h2 id="cheaper">What a lower rate would save</h2>
      <p className="hz-hint">
        Staying as you are, <Money cents={first.movedCents} /> costs{' '}
        <Money cents={first.stay.costCents} /> of interest. Three kinds of offer other banks often
        have, paying the same each month:
      </p>
      <div className="hz-cheaper">
        <div>
          <ul className="hz-tries" aria-label="Kinds of offer">
            {EXAMPLES.map((example) => (
              <li key={example.name}>
                <button
                  type="button"
                  className="hz-job"
                  aria-pressed={isExample(typed, example)}
                  onClick={() => setTyped(example)}
                >
                  <span className="hz-job-name">
                    {example.name}, {example.about}
                  </span>
                  <span className="hz-job-state">
                    <Saves moved={compare(example)!} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <Boxes typed={typed} onType={setTyped} />
        </div>
        <div aria-live="polite">
          {shown ? (
            <SideBySide moved={shown} />
          ) : (
            <p>Type a rate and a fee from 0 to 100, and whole months.</p>
          )}
        </div>
      </div>
    </section>
  )
}

const Saves = ({ moved: { savesCents } }: { moved: MovedDebt }) => (
  <>
    {savesCents < 0 ? 'costs ' : 'saves '}
    <Money cents={Math.abs(savesCents)} />
    {savesCents < 0 && ' more'}
  </>
)

/** A real offer, typed over the example. */
function Boxes({ typed, onType }: { typed: OfferText; onType: (text: OfferText) => void }) {
  const box = (key: keyof OfferText, label: string, placeholder?: string) => (
    <Box
      label={label}
      placeholder={placeholder}
      value={typed[key]}
      onType={(value) => onType({ ...typed, [key]: value })}
    />
  )
  return (
    <fieldset className="hz-offer">
      <legend>Got an offer? Type it in.</legend>
      {box('rate', 'Rate %')}
      {box('months', 'For months', 'all')}
      {box('fee', 'Fee %')}
    </fieldset>
  )
}

function Box({
  label,
  value,
  placeholder,
  onType,
}: {
  label: string
  value: string
  placeholder?: string
  onType: (value: string) => void
}) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        inputMode="decimal"
        value={value}
        placeholder={placeholder}
        onChange={(event) => onType(event.target.value)}
      />
    </div>
  )
}

/** Both costs on one scale, and what the difference comes to. */
function SideBySide({ moved }: { moved: MovedDebt }) {
  const { stay, move, savesCents } = moved
  const most = Math.max(stay.costCents, move.costCents)
  const bar = (name: string, cost: DebtCost, tone: string, note?: ReactNode) => (
    <li>
      <span>{name}</span>
      <strong>
        <Money cents={cost.costCents} />
      </strong>
      <span
        className={`hz-bar ${tone}`}
        style={{ width: `${(cost.costCents / most) * 100}%` }}
        aria-hidden="true"
      />
      <small>
        {cost.months === null ? 'Never paid off' : `Gone in ${plural(cost.months, 'month')}`}
        {note}
      </small>
    </li>
  )
  const fee = move.feeCents > 0 && (
    <>
      , <Money cents={move.feeCents} /> of it the fee
    </>
  )
  return (
    <>
      <ul className="hz-side">
        {bar('Stay as you are', stay, 'hz-owe')}
        {bar('Move it', move, 'hz-save', fee)}
      </ul>
      {savesCents > 0 ? (
        <p>
          You need to qualify, and the old card has to stay at zero after. A bank rarely takes a
          balance from its own cards, so look at another one.
        </p>
      ) : (
        <p>This one costs more than it saves, so stay as you are.</p>
      )}
    </>
  )
}
