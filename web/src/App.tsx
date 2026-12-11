// Decides what to show: first-run setup, sign-in, or the app and its screens.

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { ApiError, auth, setSignedOutHandler, UNREACHABLE } from './api/client'
import { useAction } from './api/hooks'
import { AskProvider } from './components/ask/AskProvider'
import { Starting } from './components/Starting'
import { createStartCover, StartCoverContext, useSettleStart } from './components/startCover'
import { AppProvider, useAppearance } from './lib/app'
import { useBuildCheck } from './lib/update/useBuildCheck'
import { AccountDetail } from './pages/AccountDetail'
import { BankReturn } from './pages/BankReturn'
import { BillsPage } from './pages/Bills'
import { BudgetsPage } from './pages/Budgets'
import { SubscriptionsPage } from './pages/Subscriptions'
import { ForecastPage } from './pages/Forecast'
import { CategoryPage } from './pages/Category'
import { ChatPage } from './pages/Chat'
import { CompareAccountsPage } from './pages/CompareAccounts'
import { Connect, ConnectProblem } from './pages/Connect'
import { DebtsPage } from './pages/Debts'
import { IdleCashPage } from './pages/IdleCash'
import { ImportTransactions } from './pages/ImportTransactions'
import { Inbox } from './pages/Inbox'
import { Login } from './pages/Login'
import { Moved, NEW_HOMES } from './pages/OldAddresses'
import { Overview } from './pages/Overview'
import { OwnedPage } from './pages/Owned'
import { Plan } from './pages/Plan'
import { RetirementPage } from './pages/Retirement'
import { SavingsPage } from './pages/Savings'
import { SettingsPage } from './pages/Settings'
import { SixWeeksPage } from './pages/SixWeeks'
import { Spending } from './pages/Spending'
import { SpendingOverTimePage } from './pages/SpendingOverTime'
import { Setup } from './pages/Setup'
import { TopMerchantsPage } from './pages/TopMerchants'
import { Transactions } from './pages/Transactions'
import { TripPage } from './pages/Trip'
import { Wealth } from './pages/Wealth'
import { CardPayoffPage } from './pages/CardPayoff'
import { YourPayPage } from './pages/YourPay'
import { CONNECT_ROUTES, OLD_ROUTES, paths, SCREEN_ROUTES } from './routes'
import { ResumeHostedLogin } from './components/bank/pendingHostedLogin'

/** The old addresses by name, each sent on to its new home (pages/OldAddresses.tsx). */
const OLD_NAMES = Object.keys(OLD_ROUTES) as (keyof typeof OLD_ROUTES)[]

function Centered({ children }: { children: ReactNode }) {
  return <div className="auth">{children}</div>
}

/** The app's screens, once setup is done. */
function Screens() {
  return (
    <Routes>
      <Route path={SCREEN_ROUTES.home} element={<Overview />} />
      <Route path={SCREEN_ROUTES.account} element={<AccountDetail />} />
      <Route path={SCREEN_ROUTES.compareAccounts} element={<CompareAccountsPage />} />
      <Route path={SCREEN_ROUTES.spending} element={<Spending />} />
      <Route path={SCREEN_ROUTES.activity} element={<Transactions />} />
      <Route path={SCREEN_ROUTES.importTransactions} element={<ImportTransactions />} />
      <Route path={SCREEN_ROUTES.spendingOverTime} element={<SpendingOverTimePage />} />
      <Route path={SCREEN_ROUTES.topMerchants} element={<TopMerchantsPage />} />
      <Route path={SCREEN_ROUTES.category} element={<CategoryPage />} />
      <Route path={SCREEN_ROUTES.budgets} element={<BudgetsPage />} />
      <Route path={SCREEN_ROUTES.bills} element={<BillsPage />} />
      <Route path={SCREEN_ROUTES.subscriptions} element={<SubscriptionsPage />} />
      <Route path={SCREEN_ROUTES.forecast} element={<ForecastPage />} />
      <Route path={SCREEN_ROUTES.plan} element={<Plan />} />
      <Route path={SCREEN_ROUTES.pay} element={<YourPayPage />} />
      <Route path={SCREEN_ROUTES.cardPayoff} element={<CardPayoffPage />} />
      <Route path={SCREEN_ROUTES.sixWeeks} element={<SixWeeksPage />} />
      <Route path={SCREEN_ROUTES.trip} element={<TripPage />} />
      <Route path={SCREEN_ROUTES.wealth} element={<Wealth />} />
      <Route path={SCREEN_ROUTES.owned} element={<OwnedPage />} />
      <Route path={SCREEN_ROUTES.debts} element={<DebtsPage />} />
      <Route path={SCREEN_ROUTES.retirement} element={<RetirementPage />} />
      <Route path={SCREEN_ROUTES.savings} element={<SavingsPage />} />
      <Route path={SCREEN_ROUTES.idleCash} element={<IdleCashPage />} />
      <Route path={SCREEN_ROUTES.inbox} element={<Inbox />} />
      <Route path={SCREEN_ROUTES.chat} element={<ChatPage />} />
      <Route path={SCREEN_ROUTES.settings} element={<SettingsPage />} />
      {OLD_NAMES.map((name) => (
        <Route key={name} path={OLD_ROUTES[name]} element={<Moved to={NEW_HOMES[name]} />} />
      ))}
      <Route path="*" element={<Navigate to={paths.home()} replace />} />
    </Routes>
  )
}

/** Decides what to show: first-run setup, sign-in, or the app itself. */
export function App() {
  const client = useQueryClient()
  // An installed app left open loads a deploy at the next quiet moment.
  useBuildCheck()
  useEffect(() => {
    setSignedOutHandler(() => void client.invalidateQueries({ queryKey: ['me'] }))
  }, [client])

  const status = useQuery({ queryKey: ['status'], queryFn: auth.status })
  const me = useQuery({
    queryKey: ['me'],
    queryFn: auth.me,
    enabled: status.data?.hasOwner === true,
    retry: (count, error) => !(error instanceof ApiError && error.status === 401) && count < 2,
  })
  const signedIn = me.isSuccess
  const settings = useAction('get_settings', undefined, { enabled: signedIn })
  useAppearance(settings.data?.appearance)
  const [cover] = useState(createStartCover)
  const started = useSyncExternalStore(cover.subscribe, cover.done)

  /** The screen to show, or none while a check is still under way. */
  function screen(): ReactNode {
    if (status.isError) {
      return (
        <Centered>
          <p className="notice error">{UNREACHABLE}</p>
        </Centered>
      )
    }
    if (!status.data) return null
    if (!status.data.hasOwner) return <Setup status={status.data} />
    if (me.isPending) return null
    if (!signedIn) return <Login />
    if (!settings.data) return null
    return (
      <AppProvider settings={settings.data} status={status.data}>
        <AskProvider>
          {/* A bank sign-in cut off when iOS closed the Home Screen app is picked up again. */}
          <ResumeHostedLogin />
          <Routes>
            {/* An assistant asking to connect is answered even before setup is finished. */}
            <Route path={CONNECT_ROUTES.connectProblem} element={<ConnectProblem />} />
            <Route path={CONNECT_ROUTES.connect} element={<Connect />} />
            {/* The first bank may be linked during setup, so its return is answered then too. */}
            <Route path={CONNECT_ROUTES.bankReturn} element={<BankReturn />} />
            <Route
              path="*"
              element={
                me.data.owner.onboarded ? <Screens /> : <Setup status={status.data} signedIn />
              }
            />
          </Routes>
        </AskProvider>
      </AppProvider>
    )
  }

  const shown = screen()
  useSettleStart(cover, shown !== null)
  return (
    <StartCoverContext.Provider value={cover}>
      {/* Always first, so one wheel keeps swinging from the first check
          until the first page is ready beneath it. */}
      {(shown === null || !started) && <Starting error={settings.error} />}
      {shown}
    </StartCoverContext.Provider>
  )
}
