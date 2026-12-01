// A card or loan's interest rate and monthly payment, which a payoff plan
// needs. Where the bank sends them, they show as placeholders and the plan
// uses them; a figure typed here is the owner's and wins over the bank's.
// Only the owner's own figures fill the fields, so saving one never freezes
// the bank's current figure in as theirs.

import { useState, type FormEvent } from 'react'
import type { Account } from '../../api/client'
import { useActionMutation } from '../../api/hooks'
import { ErrorNote } from '../../components/ui'
import { AmountNote, useAmountField } from '../../components/AmountNote'
import { parseMoney, parseRate } from '../../lib/format'
import { Money } from '../../components/design/Money'

/** The rate and payment the owner set themselves; null where the bank's figure stands. */
function ownTerms(account: Account) {
  return {
    aprPercent: account.aprFromBank ? null : account.aprPercent,
    minimumPaymentCents: account.minimumFromBank ? null : account.minimumPaymentCents,
  }
}

export function DebtTerms({ account }: { account: Account }) {
  const own = ownTerms(account)
  const [rate, setRate] = useState(own.aprPercent === null ? '' : String(own.aprPercent))
  const [minimum, setMinimum] = useState(
    own.minimumPaymentCents === null ? '' : String(own.minimumPaymentCents / 100),
  )
  const save = useActionMutation('update_account')
  const aprPercent = parseRate(rate)
  const minimumPaymentCents = parseMoney(minimum)
  const rateChanged = aprPercent !== own.aprPercent
  const minimumChanged = minimumPaymentCents !== own.minimumPaymentCents
  // A blank rate or payment clears it, but one typed that cannot be read
  // ("-5" or "150" for a rate, "6O" or "-5" for a payment) must not.
  const badRate = aprPercent === null && rate.trim() !== ''
  const paymentField = useAmountField(minimum, { min: 0 })
  const badPayment = paymentField.note !== null

  function submit(event: FormEvent) {
    event.preventDefault()
    // Only what changed, so a bank figure left as a placeholder stays the bank's.
    save.mutate({
      id: account.id,
      ...(rateChanged && { aprPercent }),
      ...(minimumChanged && { minimumPaymentCents }),
    })
  }

  const fromBank = account.aprFromBank || account.minimumFromBank

  return (
    <form className="list-row wrap" onSubmit={submit} aria-label={`${account.name} terms`}>
      <span className="grow stack-sm" style={{ gap: 0, minWidth: 140 }}>
        <span style={{ fontWeight: 500 }}>{account.name}</span>
        <span className="small muted">
          <Money cents={account.balanceCents ?? 0} precision="cents" /> owed
          {fromBank && ", blank fields use your bank's figures"}
        </span>
      </span>
      <label className="small muted row" style={{ gap: 6 }}>
        <input
          className="input num"
          style={{ width: 80 }}
          inputMode="decimal"
          aria-label={`${account.name} interest rate`}
          placeholder={account.aprFromBank ? String(account.aprPercent) : 'APR'}
          value={rate}
          onChange={(e) => setRate(e.target.value)}
        />
        %
      </label>
      <input
        className="input num"
        style={{ width: 110 }}
        inputMode="decimal"
        aria-label={`${account.name} monthly payment`}
        placeholder={paymentPlaceholder(account)}
        {...paymentField.inputProps}
        value={minimum}
        onChange={(e) => setMinimum(e.target.value)}
      />
      <button
        type="submit"
        className="btn"
        disabled={(!rateChanged && !minimumChanged) || badRate || badPayment || save.isPending}
      >
        Save
      </button>
      {/* One row of a list, so the line takes room only once it has words. */}
      <AmountNote id={paymentField.id} text={paymentField.shown} fit />
      <ErrorNote error={save.error} />
    </form>
  )
}

/** The bank's minimum where it sends one; else a card's can be estimated from its balance, a loan's cannot. */
function paymentPlaceholder(account: Account): string {
  if (account.minimumFromBank && account.minimumPaymentCents !== null) {
    return String(account.minimumPaymentCents / 100)
  }
  return account.type === 'credit' ? 'Minimum, est.' : 'Payment'
}
