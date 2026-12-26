// Every address the app's router answers, by name, and the builders every
// link uses to reach them. The router (App.tsx) and the browser tests' phone
// layout guard both read these lists, and the guard fails when a screen route
// has no screen of its own there. A lint rule refuses any other <Route> path
// but "*", so a new screen cannot reach the app without being checked on a
// phone. It imports nothing, so the browser tests can read it without the app.

/** The screens of an app that is set up, in the router's order. */
export const SCREEN_ROUTES = {
  /** Home: am I OK right now? Every account is listed there. */
  home: '/',
  /** The new Home, open to try beside the current one until it takes its place. */
  horizon: '/horizon',
  /** The new Spending, beside the current one the same way. */
  horizonSpending: '/horizon/spending',
  /** The new Plan. */
  horizonPlan: '/horizon/plan',
  /** Wealth in the new look, beside the current one until it does everything that one does. */
  horizonWealth: '/horizon/wealth',
  /** One account's own page, opened from Home's accounts. */
  account: '/accounts/:id',
  /** Pick accounts to add up, with their money in and out together. Static, so it wins over :id. */
  compareAccounts: '/accounts/compare',
  /** Spending this period: am I on budget, where is it landing, and every category's budget. */
  spending: '/spending',
  /**
   * Bills and subscriptions, checking until payday and the weeks ahead: static,
   * so it wins over :id.
   */
  bills: '/spending/bills',
  /**
   * Every transaction, with filters in the query (see paths.activity), and
   * spending period by period, the one picked in the query too.
   */
  activity: '/spending/activity',
  importTransactions: '/spending/activity/import',
  /** A whole year of money: what came in, where it went and what was kept. */
  year: '/spending/year',
  /** One category's own page. Static paths above win over this one. */
  category: '/spending/:id',
  /**
   * Plan: where does this paycheck go, and am I on track for what I'm saving
   * for? Your pay and the paystub are here too.
   */
  plan: '/plan',
  /** Paying off your debts: the card plans drawn, when each card is clear, and every card's and loan's terms. */
  cardPayoff: '/plan/cards',
  /** One trip, by its first and last day. */
  trip: '/plan/trips/:start/:end',
  /**
   * Wealth: net worth and what it is made of, the things entered by hand,
   * and how much you save.
   */
  wealth: '/wealth',
  retirement: '/wealth/retirement',
  /** The Inbox: what needs the owner now, then every alert as it happened. */
  inbox: '/inbox',
  /** Chat with Leeway about the owner's money, only when the server has an AI key. */
  chat: '/chat',
  /** Settings; the group is optional. */
  settings: '/settings/:group?',
} as const

/**
 * Screens reached from outside the app, answered even before setup is
 * finished: an assistant's sign-in, and a bank's return.
 */
export const CONNECT_ROUTES = {
  /** A sign-in Leeway refused before asking the owner anything. */
  connectProblem: '/connect',
  /** One waiting sign-in to approve or deny. */
  connect: '/connect/:id',
  /**
   * Where a bank that signs in on its own site sends the owner back, to
   * finish linking there. The server's PLAID_RETURN_PATH (config.ts) is this
   * same address, and the Plaid dashboard must allow it.
   */
  bankReturn: '/plaid/return',
} as const

/**
 * Addresses the app used to have. Each one only redirects to its new home, so
 * links in emails, the phone widget, stored notifications and assistants keep
 * working for good. They are not screens, so the layout guard skips them.
 */
export const OLD_ROUTES = {
  /** The accounts had a screen of their own before Home listed them. */
  accounts: '/accounts',
  /** An account's page and Compare accounts, while the accounts were under Wealth. */
  wealthAccount: '/wealth/accounts/:id',
  wealthCompare: '/wealth/compare',
  transactions: '/transactions',
  importTransactions: '/transactions/import',
  budgets: '/budgets',
  category: '/budgets/:id',
  /** A section of the old Plan screen; Plan's own pages above win over it. */
  planSection: '/plan/:section',
  trip: '/trips/:start/:end',
  /** The address Settings had when it was called Customize. */
  customize: '/customize/:group?',
  /** Every alert had its own page before the Inbox held them. */
  alerts: '/alerts',
  /** Bills and subscriptions, while they sat under Payday. */
  paydayBills: '/payday/bills',
  /** Payday and Goals were tabs of their own before Plan held both. */
  payday: '/payday',
  paydayPay: '/payday/pay',
  paydaySixWeeks: '/payday/six-weeks',
  goals: '/goals',
  goalsTrip: '/goals/trips/:start/:end',
  /** Subscriptions had a page of their own before Bills and subscriptions held them. */
  subscriptions: '/spending/subscriptions',
  /** Top merchants had a page of their own before Activity held them. */
  topMerchants: '/spending/merchants',
  /** The six weeks ahead had a page under Plan before Bills and ahead held them. */
  sixWeeks: '/plan/six-weeks',
  /** Debts had a page under Wealth before Paying off your debts held them. */
  debts: '/wealth/debts',
  /** Cash that could earn more had a page before Net worth held it. */
  idleCash: '/wealth/idle-cash',
  /** Each page below had its own address before the eight-page map folded it in. */
  spendingBudgets: '/spending/budgets',
  forecast: '/spending/forecast',
  spendingOverTime: '/spending/over-time',
  pay: '/plan/pay',
  owned: '/wealth/owned',
  savings: '/wealth/savings',
} as const

export const ROUTES = { ...SCREEN_ROUTES, ...CONNECT_ROUTES } as const

export type RouteName = keyof typeof ROUTES

/** Query parameters as a link builder takes them: a plain record or URLSearchParams. */
export type Query = URLSearchParams | Record<string, string>

/** A path with its query, leaving off the "?" when there is nothing to ask. */
function withQuery(path: string, query?: Query): string {
  const search = new URLSearchParams(query).toString()
  return search ? `${path}?${search}` : path
}

/**
 * Which budget period a Spending page shows, as its query: none for the
 * current one (0), so its plain address stays its everyday one.
 */
function periodQuery(period = 0): Record<string, string> {
  return period === 0 ? {} : { period: String(period) }
}

/** One path segment, so an id with a slash or a space cannot change the address. */
const segment = (value: string) => encodeURIComponent(value)

/**
 * The address of every screen, for links. Each one builds the same path its
 * route above answers, so a link and the router can never disagree.
 */
export const paths = {
  home: () => SCREEN_ROUTES.home,
  horizon: () => SCREEN_ROUTES.horizon,
  horizonSpending: () => SCREEN_ROUTES.horizonSpending,
  /** The new Plan, with the queries plan() takes. */
  horizonPlan: (query?: Query) => withQuery(SCREEN_ROUTES.horizonPlan, query),
  horizonWealth: () => SCREEN_ROUTES.horizonWealth,
  account: (id: string) => `/accounts/${segment(id)}`,
  compareAccounts: () => SCREEN_ROUTES.compareAccounts,
  /** Spending, on an earlier budget period when given one (-1 is the last). */
  spending: (period?: number) => withQuery(SCREEN_ROUTES.spending, periodQuery(period)),
  /** All activity, narrowed by any filters (account, category, merchant, range). */
  activity: (filters?: Query) => withQuery(SCREEN_ROUTES.activity, filters),
  /** Activity with spending over time on the period given, whose merchants it lists. */
  overTime: (period?: number) => withQuery(SCREEN_ROUTES.activity, periodQuery(period)),
  importTransactions: () => SCREEN_ROUTES.importTransactions,
  year: () => SCREEN_ROUTES.year,
  /** One category's page, on an earlier budget period when given one, as Spending is. */
  category: (id: string, period?: number) =>
    withQuery(`${SCREEN_ROUTES.spending}/${segment(id)}`, periodQuery(period)),
  /** Plan, with a query that can open a new goal's form (see GoalsSection). */
  plan: (query?: Query) => withQuery(SCREEN_ROUTES.plan, query),
  /** Bills and subscriptions, opened onto one bill's form when given its id. */
  bills: (billId?: string) => withQuery(SCREEN_ROUTES.bills, billId ? { bill: billId } : {}),
  cardPayoff: () => SCREEN_ROUTES.cardPayoff,
  trip: (startsOn: string, endsOn: string) =>
    `${SCREEN_ROUTES.plan}/trips/${segment(startsOn)}/${segment(endsOn)}`,
  wealth: () => SCREEN_ROUTES.wealth,
  retirement: () => SCREEN_ROUTES.retirement,
  inbox: () => SCREEN_ROUTES.inbox,
  chat: () => SCREEN_ROUTES.chat,
  /** Settings, opening on the group used last (settingsPath links to one group). */
  settings: () => '/settings',
} as const

/**
 * Where each section of the old Plan screen lives now. Its paycheck and
 * goals are the new Plan tab, where a section it never had lands too.
 */
const PLAN_SECTIONS: Record<string, () => string> = {
  payday: () => paths.plan(),
  bills: () => SCREEN_ROUTES.bills,
  goals: () => paths.plan(),
  debts: paths.cardPayoff,
  'net-worth': paths.wealth,
  retirement: paths.retirement,
  ahead: () => SCREEN_ROUTES.bills,
}

/** The new home of an old Plan section, by the section's name in the old address. */
export function planSectionHome(section: string | undefined): string {
  const home = section !== undefined && Object.hasOwn(PLAN_SECTIONS, section)
  return home ? PLAN_SECTIONS[section]!() : paths.plan()
}
