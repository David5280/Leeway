// Home, drawn as the Horizon: the best money move today, and the picture of
// everything it leads to, from the next paychecks to retirement. The owner
// can take hold of it (split today's money their own way, reorder their list,
// try a splurge) and every figure follows, worked out in the browser with the
// server's own rules (outcome.ts). Nothing here is saved or sent anywhere.

import { useMemo, useState, type ReactNode } from 'react'
import { Link, NavLink } from 'react-router-dom'
import '@fontsource/saira-semi-condensed/400.css'
import '@fontsource/saira-semi-condensed/500.css'
import '@fontsource/saira-semi-condensed/600.css'
import { useAction } from '../api/hooks'
import { Bell } from '../components/Bell'
import { TABS } from '../components/shell/tabs'
import { useHoldStart } from '../components/startCover'
import { Icon } from '../components/ui'
import { paths } from '../routes'
import { GoalList } from './GoalList'
import { Headline } from './Headline'
import './horizon.css'
import { TODAY, type Moment } from './moment'
import { NextDollar } from './NextDollar'
import { AS_PLANNED, outcomeOf, type Choice, type Horizon } from './outcome'
import { drawnStretches } from './picture/layers'
import { Picture } from './picture/Picture'
import { Readout } from './Readout'
import { Splurge } from './Splurge'
import { Unusual } from './Unusual'

export function HorizonPage() {
  const { data, error } = useAction('get_horizon')
  useHoldStart(data !== undefined || error !== null)
  return (
    <div className="hz">
      <TopBar />
      <main>
        {data && <Horizon horizon={data} />}
        {error && !data && (
          <Problem>Leeway couldn’t work this out just now. {error.message}</Problem>
        )}
        {!data && !error && (
          <p className="hz-say" role="status">
            Working out your best move…
          </p>
        )}
      </main>
      <footer className="hz-foot">
        The new Home, still being built. <Link to={paths.home()}>Open the current one</Link>
      </footer>
    </div>
  )
}

const Problem = ({ children }: { children: ReactNode }) => (
  <p className="hz-say" role="alert">
    {children}
  </p>
)

/** The name, the four tabs, then the Inbox and Settings. */
function TopBar() {
  return (
    <header className="hz-top">
      <span className="hz-brand">leeway</span>
      <nav aria-label="Main">
        {TABS.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to === paths.home() ? paths.horizon() : tab.to}
            className={({ isActive }) => (isActive ? 'active' : '')}
          >
            {tab.label}
          </NavLink>
        ))}
      </nav>
      <div className="hz-tools">
        <Bell />
        <NavLink to={paths.settings()} aria-label="Settings">
          <Icon name="gear" size={20} />
        </NavLink>
      </div>
    </header>
  )
}

function Horizon({ horizon }: { horizon: Horizon }) {
  const [choice, setChoice] = useState<Choice>(AS_PLANNED)
  const [moment, setMoment] = useState<Moment>(TODAY)
  const outcome = useMemo(() => outcomeOf(horizon, choice), [horizon, choice])
  const stretches = useMemo(() => drawnStretches(horizon, outcome), [horizon, outcome])
  const change = (part: Partial<Choice>) => setChoice((before) => ({ ...before, ...part }))
  const looking = { horizon, outcome, stretches, moment }
  if (!horizon.now.cashKnown) return <Headline horizon={horizon} outcome={outcome} />
  return (
    <>
      <div className="hz-view">
        <div className="hz-lead">
          <Headline horizon={horizon} outcome={outcome} />
          <Splurge
            horizon={horizon}
            outcome={outcome}
            choice={choice}
            onChoice={change}
            onReset={() => setChoice(AS_PLANNED)}
          />
        </div>
        <Readout {...looking} />
        <Picture {...looking} onMoment={setMoment} onChoice={change} />
      </div>
      <div className="hz-low">
        <NextDollar nextDollar={horizon.nextDollar} />
        {outcome.ahead && (
          <GoalList horizon={horizon} outcome={outcome} onOrder={(order) => change({ order })} />
        )}
        <Unusual today={horizon.today} />
      </div>
    </>
  )
}
