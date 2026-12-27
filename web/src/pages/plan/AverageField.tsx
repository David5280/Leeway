// What a bill that swings with the season, like heating, comes to on average
// over a year. The amount says what the next one is likely to be, and this is
// what the months ahead count on, so a cold month never stands for them all.
// Left empty, Leeway counts on the one it worked out from the bill's own last
// year of payments, once there is one.

import { AmountNote, useAmountField } from '../../components/AmountNote'
import { Money } from '../../components/design/Money'
import { Setting } from '../../components/ui'
import { amountNote } from '../../lib/amountNote'
import { parseMoney } from '../../lib/format'

const RULES = { min: 0 }

/** What the text says the average is; null for none. */
export const averageOf = (text: string): number | null => parseMoney(text) || null

/** Whether the form can be saved with this text: an amount, or nothing. */
export const averageReads = (text: string): boolean => amountNote(text, RULES) === null

export function AverageField({
  text,
  learnedCents = null,
  onChange,
}: {
  text: string
  /** What Leeway worked out from its payments; null for a steady bill or a new one. */
  learnedCents?: number | null
  onChange: (text: string) => void
}) {
  const field = useAmountField(text, RULES)
  return (
    <Setting
      label="Average over a year"
      hint={
        learnedCents === null ? (
          'For one that swings with the season, like power. Empty if it’s steady'
        ) : (
          <>
            Left empty, Leeway counts <Money cents={learnedCents} precision="cents" />, from its
            last year of payments
          </>
        )
      }
    >
      <div className="row wrap">
        <input
          className="input num"
          style={{ width: 110 }}
          inputMode="decimal"
          aria-label="Average over a year"
          {...field.inputProps}
          value={text}
          onChange={(event) => onChange(event.target.value)}
        />
        <AmountNote id={field.id} text={field.shown} />
      </div>
    </Setting>
  )
}
