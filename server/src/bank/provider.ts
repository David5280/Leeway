// The bank data source, kept behind an interface so Plaid can be swapped for
// another aggregator (Teller, SimpleFIN) without touching the rest of the app.
// Providers here only ever read: nothing in this interface can move money.

import type { IsoDate } from '../lib/dates.js'

export type AccountType = 'depository' | 'credit' | 'loan' | 'investment' | 'property' | 'other'

export interface BankAccount {
  providerAccountId: string
  name: string
  officialName: string | null
  mask: string | null
  type: AccountType
  subtype: string | null
  /** For credit and loan accounts this is the amount owed, as a positive number. */
  balanceCents: number | null
  availableCents: number | null
  creditLimitCents: number | null
  currency: string
}

export interface BankTransaction {
  providerTransactionId: string
  pendingProviderTransactionId: string | null
  providerAccountId: string
  /** The day the purchase was made, which may be before the bank posted it. */
  date: IsoDate
  name: string
  merchantName: string | null
  /** Plaid's id for the business, when it recognised one; never set for a person. */
  merchantEntityId?: string | null
  /** Positive is money leaving the account. */
  amountCents: number
  currency: string
  pending: boolean
  categoryPrimary: string | null
  categoryDetailed: string | null
}

export interface SyncPage {
  added: BankTransaction[]
  modified: BankTransaction[]
  removed: string[]
  nextCursor: string
  hasMore: boolean
}

export interface LinkedItem {
  accessToken: string
  itemId: string
  institutionId: string | null
  institutionName: string | null
}

/** One of a card's interest rates, as the bank lists it. */
export interface BankApr {
  type: 'purchase' | 'cash' | 'balance_transfer' | 'special'
  /** In basis points: 2499 is 24.99%. */
  aprBps: number
  /** The part of the balance charged at this rate, when the bank says. */
  balanceCents: number | null
  /** Interest this rate added on the latest statement, when the bank says. */
  interestCents: number | null
}

/**
 * What the bank says about a card or loan beyond its balance. Any field the
 * bank leaves out is null: not every lender sends every one.
 */
export interface BankLiability {
  providerAccountId: string
  kind: 'credit' | 'student' | 'mortgage'
  nextPaymentDueDate: IsoDate | null
  /** The minimum on the latest statement; for a mortgage, its monthly payment. */
  minimumPaymentCents: number | null
  lastStatementBalanceCents: number | null
  lastStatementDate: IsoDate | null
  lastPaymentCents: number | null
  lastPaymentDate: IsoDate | null
  isOverdue: boolean | null
  /** A card's purchase APR, or a loan's interest rate, in basis points. */
  aprBps: number | null
  /** Every APR a card lists; empty for a loan. */
  aprs: BankApr[]
  payoffDate: IsoDate | null
  /** What a mortgage is behind by. */
  pastDueCents: number | null
}

/**
 * The bank's answer when asked about a login's cards and loans: their
 * details; none to describe (no card or loan, or a bank that does not say);
 * or the owner has to reconnect to share them.
 */
export type LiabilitiesResult =
  | { status: 'shared'; liabilities: BankLiability[] }
  | { status: 'none' }
  | { status: 'needs_consent' }

/** One thing an investment or retirement account holds, as the bank values it. */
export interface BankHolding {
  providerAccountId: string
  securityId: string
  name: string
  ticker: string | null
  /** The bank's type for it, like "equity", "etf" or "mutual fund". */
  securityType: string | null
  quantity: number
  valueCents: number
  /** What was paid for all of it, when the bank knows. */
  costBasisCents: number | null
}

/** What a trade or cash movement inside an account was, in plain terms. */
export type InvestmentKind =
  | 'buy'
  | 'sell'
  | 'dividend'
  | 'interest'
  | 'contribution'
  | 'withdrawal'
  | 'fee'
  | 'transfer'
  | 'other'

/** A buy, sale, dividend, contribution or fee inside an investment account. */
export interface BankInvestmentTransaction {
  providerTransactionId: string
  providerAccountId: string
  date: IsoDate
  name: string
  kind: InvestmentKind
  securityName: string | null
  ticker: string | null
  quantity: number | null
  /** Positive is cash leaving the account's cash (a buy, a fee); negative is cash coming in. */
  amountCents: number
  feesCents: number | null
}

/** A login's holdings, and what happened in its accounts between two days. */
export interface BankInvestments {
  holdings: BankHolding[]
  transactions: BankInvestmentTransaction[]
}

/** The bank's answer when asked about a login's investments, read like LiabilitiesResult. */
export type InvestmentsResult =
  ({ status: 'shared' } & BankInvestments) | { status: 'none' } | { status: 'needs_consent' }

/** How to open the bank's login window. */
export interface LinkTokenOptions {
  /** Opens the window for this existing login (repairing it) instead of for a new bank. */
  accessToken?: string
  /** With an access token: also let the owner choose which accounts the login shares. */
  chooseAccounts?: boolean
  webhookUrl?: string | null
  /**
   * Also opens it as a page on Plaid's own site (Hosted Link), for an app
   * whose bank sign-ins finish in another browser that cannot hand back.
   */
  hosted?: boolean
}

/** A login window's token, and its page on Plaid's own site when one was asked for. */
export interface LinkToken {
  token: string
  hostedUrl: string | null
}

/** A bank linked on Plaid's own page: its token, and which bank and accounts were picked. */
export interface HostedLink {
  publicToken: string
  institution: { id: string; name: string } | null
  accounts: { name: string; mask: string | null }[]
}

/**
 * How a sign-in on Plaid's own page went: still going; closed without
 * finishing; or finished, with the bank it linked (null when Plaid finished
 * without one, as a repaired login can).
 */
export type HostedLinkResult =
  { status: 'waiting' } | { status: 'exited' } | { status: 'finished'; link: HostedLink | null }

/** What a bank webhook tells us, after its signature has been checked. */
export interface BankWebhook {
  itemId: string
  event: 'sync' | 'needs_reauth' | 'repaired' | 'ignored'
}

export interface BankProvider {
  readonly name: string
  /** A short-lived token the browser uses to open the bank login. Pass an access token to repair a login. */
  createLinkToken(options: LinkTokenOptions): Promise<LinkToken>
  /** How the sign-in on the hosted page of `linkToken` went. */
  getHostedLinkResult(linkToken: string): Promise<HostedLinkResult>
  exchangePublicToken(publicToken: string): Promise<LinkedItem>
  getAccounts(accessToken: string): Promise<BankAccount[]>
  /** One page of changes since `cursor` (null = from the beginning). */
  syncTransactions(accessToken: string, cursor: string | null): Promise<SyncPage>
  /** Due dates, minimums, statements and rates for the login's cards and loans. */
  getLiabilities(accessToken: string): Promise<LiabilitiesResult>
  /** What the login's investment accounts hold, and their activity from `since` to `until`. */
  getInvestments(accessToken: string, since: IsoDate, until: IsoDate): Promise<InvestmentsResult>
  /**
   * Whether a bank shares cards' details (due dates, minimums) at all, by its
   * institution id; null when the provider cannot say.
   */
  sharesCardDetails(institutionId: string): Promise<boolean | null>
  removeItem(accessToken: string): Promise<void>
  /** Verifies and reads a webhook. Throws if the signature does not check out. */
  parseWebhook(
    rawBody: string,
    headers: Record<string, string | string[] | undefined>,
  ): Promise<BankWebhook>
}

/**
 * A failure from the bank. `needsReauth` means the person must log in to the
 * bank again; `code` is the bank's own name for the failure, when it gave one.
 */
export class BankError extends Error {
  /**
   * `message` is shown to the owner; `detail` is the bank's own wording, for
   * deciding what to retry, and is the message unless the bank said more.
   */
  constructor(
    message: string,
    readonly needsReauth = false,
    readonly code: string | null = null,
    readonly detail: string = message,
  ) {
    super(message)
  }
}
