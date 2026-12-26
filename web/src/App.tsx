// Decides what to show: first-run setup, sign-in, or the app and its screens.

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Fragment, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { ApiError, auth, setSignedOutHandler, UNREACHABLE } from './api/client'
import { useAction } from './api/hooks'
import { AskProvider } from './components/ask/AskProvider'
import { Starting } from './components/Starting'
import { createStartCover, StartCoverContext, useSettleStart } from './components/startCover'
import { ActivityPage } from './horizon/activity/ActivityPage'
import { BillsPage } from './horizon/bills/BillsPage'
import { AccountPage } from './horizon/account/AccountPage'
import { ComparePage } from './horizon/account/ComparePage'
import { CategoryPage } from './horizon/category/CategoryPage'
import { RetirementPage } from './horizon/retirement/RetirementPage'
import { DebtsPage } from './horizon/debts/DebtsPage'
import { HorizonPage } from './horizon/HorizonPage'
import { InboxPage } from './horizon/inbox/InboxPage'
import { PlanPage } from './horizon/plan/PlanPage'
import { SpendingPage } from './horizon/spending/SpendingPage'
import { TripPage } from './horizon/trip/TripPage'
import { WealthPage } from './horizon/wealth/WealthPage'
import { YearPage } from './horizon/year/YearPage'
import { AppProvider, useAppearance } from './lib/app'
import { useBuildCheck } from './lib/update/useBuildCheck'
import { AccountDetail } from './pages/AccountDetail'
import { BankReturn } from './pages/BankReturn'
import { BillsPage as CurrentBills } from './pages/Bills'
import { CategoryPage as CurrentCategory } from './pages/Category'
import { ChatPage } from './pages/Chat'
import { CompareAccountsPage } from './pages/CompareAccounts'
import { Connect, ConnectProblem } from './pages/Connect'
import { ImportTransactions } from './pages/ImportTransactions'
import { Inbox } from './pages/Inbox'
import { Login } from './pages/Login'
import { Moved, NEW_HOMES } from './pages/OldAddresses'
import { Overview } from './pages/Overview'
import { Plan } from './pages/Plan'
import { RetirementPage as CurrentRetirement } from './pages/Retirement'
import { SettingsPage } from './pages/Settings'
import { Spending } from './pages/Spending'
import { Setup } from './pages/Setup'
import { TabPage, TriedPage } from './pages/TabPage'
import { Transactions } from './pages/Transactions'
import { TripPage as CurrentTrip } from './pages/Trip'
import { Wealth } from './pages/Wealth'
import { CardPayoffPage } from './pages/CardPayoff'
import { CONNECT_ROUTES, OLD_ROUTES, paths, SCREEN_ROUTES } from './routes'
import { ResumeHostedLogin } from './components/bank/pendingHostedLogin'

/** The old addresses by name, each sent on to its new home (pages/OldAddresses.tsx). */
const OLD_NAMES = Object.keys(OLD_ROUTES) as (keyof typeof OLD_ROUTES)[]

/** Each tab by its route, the page there now, the one rebuilt in the new look and the route that is tried at. */
const TABS = [
  {
    tab: 'home',
    tried: 'horizon',
    current: <Overview />,
    rebuilt: <HorizonPage />,
  },
  {
    tab: 'spending',
    tried: 'horizonSpending',
    current: <Spending />,
    rebuilt: <SpendingPage />,
  },
  {
    tab: 'plan',
    tried: 'horizonPlan',
    current: <Plan />,
    rebuilt: <PlanPage />,
  },
  {
    tab: 'wealth',
    tried: 'horizonWealth',
    current: <Wealth />,
    rebuilt: <WealthPage />,
  },
] as const

function Centered({ children }: { children: ReactNode }) {
  return <div className="auth">{children}</div>
}

/** The app's screens, once setup is done. */
function Screens() {
  return (
    <Routes>
      {TABS.map(({ tab, tried, current, rebuilt }) => (
        <Fragment key={tab}>
          <Route
            path={SCREEN_ROUTES[tab]}
            element={<TabPage current={current} rebuilt={rebuilt} />}
          />
          <Route
            path={SCREEN_ROUTES[tried]}
            element={<TriedPage tab={SCREEN_ROUTES[tab]}>{rebuilt}</TriedPage>}
          />
        </Fragment>
      ))}
      <Route
        path={SCREEN_ROUTES.account}
        element={<TabPage current={<AccountDetail />} rebuilt={<AccountPage />} />}
      />
      <Route
        path={SCREEN_ROUTES.compareAccounts}
        element={<TabPage current={<CompareAccountsPage />} rebuilt={<ComparePage />} />}
      />
      <Route
        path={SCREEN_ROUTES.activity}
        element={<TabPage current={<Transactions />} rebuilt={<ActivityPage />} />}
      />
      <Route path={SCREEN_ROUTES.importTransactions} element={<ImportTransactions />} />
      {/* Made for the new look; in another, a link to it opens spending over time. */}
      <Route
        path={SCREEN_ROUTES.year}
        element={<TabPage current={<Moved to={() => paths.activity()} />} rebuilt={<YearPage />} />}
      />
      <Route
        path={SCREEN_ROUTES.category}
        element={<TabPage current={<CurrentCategory />} rebuilt={<CategoryPage />} />}
      />
      <Route
        path={SCREEN_ROUTES.bills}
        element={<TabPage current={<CurrentBills />} rebuilt={<BillsPage />} />}
      />
      <Route
        path={SCREEN_ROUTES.cardPayoff}
        element={<TabPage current={<CardPayoffPage />} rebuilt={<DebtsPage />} />}
      />
      <Route
        path={SCREEN_ROUTES.trip}
        element={<TabPage current={<CurrentTrip />} rebuilt={<TripPage />} />}
      />
      <Route
        path={SCREEN_ROUTES.retirement}
        element={<TabPage current={<CurrentRetirement />} rebuilt={<RetirementPage />} />}
      />
      <Route
        path={SCREEN_ROUTES.inbox}
        element={<TabPage current={<Inbox />} rebuilt={<InboxPage />} />}
      />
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
