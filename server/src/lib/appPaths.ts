// Addresses of the web app's screens that the server links to: notifications,
// pushes and their taps, and Chat's answers. The web app's own list
// (web/src/routes.ts) is the source; a web test checks every address here
// against it, so the two cannot drift. Old addresses still redirect there, so
// links already stored or sent keep working.

export const APP_PATHS = {
  /** Bills and subscriptions, under Spending. */
  bills: '/spending/bills',
  /** All activity, under Spending. */
  activity: '/spending/activity',
  /** Plan, where the payday playbook is. */
  plan: '/plan',
  /** The Inbox: what needs the owner now, then every alert as it happened. */
  inbox: '/inbox',
  /** One account's own page. */
  account: (id: string) => `/accounts/${encodeURIComponent(id)}`,
  /** All activity on one account, every date, narrowed to one charge's merchant. */
  merchantActivity: (accountId: string, charge: { id: string; merchant: string | null }) => {
    const query = new URLSearchParams({ account: accountId, range: 'all', merchant: charge.id })
    if (charge.merchant !== null) query.set('merchantName', charge.merchant)
    return `/spending/activity?${query.toString()}`
  },
  /** One category's own page, under Spending. */
  category: (id: string) => `/spending/${encodeURIComponent(id)}`,
  /** One group of Settings, like /settings/banks. */
  settings: (group: 'banks' | 'ai') => `/settings/${group}`,
} as const

/**
 * The screens Chat may link an answer to, by the name the owner sees, so an
 * answer can say "see [Plan](/plan)". Only fixed addresses: an id the
 * model made up would lead nowhere.
 */
export const LINKABLE_SCREENS = {
  Home: '/',
  'Compare accounts': '/accounts/compare',
  Spending: '/spending',
  Budgets: '/spending/budgets',
  'All activity': APP_PATHS.activity,
  'Spending over time': '/spending/over-time',
  'Top merchants': '/spending/merchants',
  'Bills and subscriptions': APP_PATHS.bills,
  Forecast: '/spending/forecast',
  Plan: APP_PATHS.plan,
  'Your pay': '/plan/pay',
  'Paying off your cards': '/plan/cards',
  'Six weeks ahead': '/plan/six-weeks',
  Wealth: '/wealth',
  'Things you own and owe': '/wealth/owned',
  Debts: '/wealth/debts',
  Retirement: '/wealth/retirement',
  'How much you save': '/wealth/savings',
  'Cash that could earn more': '/wealth/idle-cash',
  Inbox: APP_PATHS.inbox,
  Settings: '/settings',
} as const satisfies Record<string, string>
