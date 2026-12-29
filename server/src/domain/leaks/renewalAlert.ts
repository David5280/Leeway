// A yearly charge about to come back, as an account alert. Pure wording: the
// charge comes in already found (renewals.ts). It is an estimate from last
// year's charge, so the words say "likely" and "around", and like a leak it
// names the merchant only when the name is safe to show (leakNames.ts).

import type { AccountAlert, AlertFormat } from '../accountAlerts.js'
import type { LeakPlace } from './leakAlerts.js'
import type { DueRenewal } from './renewals.js'

/** "$130 last time", then ", up from $120" when the year before is known and it moved. */
function priceWords({ charge, before }: DueRenewal, money: AlertFormat['money']): string {
  const last = `${money(charge.amountCents)} last time`
  if (!before || before.amountCents === charge.amountCents) return last
  const way = charge.amountCents > before.amountCents ? 'up' : 'down'
  return `${last}, ${way} from ${money(before.amountCents)}`
}

/**
 * What to do while there is time. A card's fee can be ended without closing
 * the card, so it is weighed against what the card gave back.
 */
function adviceFor({ charge, creditsCents }: DueRenewal, money: AlertFormat['money']): string {
  if (creditsCents === null) return 'Put money aside for it, or cancel before then.'
  if (creditsCents >= charge.amountCents) return "The card's credits since then covered it."
  const back =
    creditsCents > 0
      ? `It gave back ${money(creditsCents)} in credits since. If its perks aren't worth the rest`
      : "If its perks aren't worth that"
  return `${back}, ask the bank before then about a card with no yearly fee.`
}

/** What is due again, named only when the name is safe to show. */
const whatIsDue = ({ creditsCents }: DueRenewal, merchant: string | null): string =>
  creditsCents === null ? (merchant ?? 'A yearly charge') : "A card's yearly fee"

/**
 * "Acme Club is likely due again around Mar 1: $130 last time, up from $120.
 * Put money aside for it, or cancel before then."
 */
export function renewalAlert(
  renewal: DueRenewal,
  { accountId, accountName, merchant }: LeakPlace & { accountId: string },
  { money, date }: AlertFormat,
): AccountAlert {
  const { charge, dueDate, before } = renewal
  const due = `${whatIsDue(renewal, merchant)} is likely due again around ${date(dueDate)}`
  return {
    kind: 'renewal',
    severity: 'info',
    accountId,
    accountName,
    amountCents: charge.amountCents,
    count: 1,
    date: dueDate,
    message: `${due}: ${priceWords(renewal, money)}. ${adviceFor(renewal, money)}`,
    summary: `${due}, ${money(charge.amountCents)} last time.`,
    charge: {
      id: charge.id,
      merchant,
      previousCents: before?.amountCents ?? null,
      previousId: before?.id ?? null,
    },
  }
}
