// Home: "Am I OK right now?" It reads top to bottom as the map has it:
// Heads up (only when something needs the owner, so it comes first), a
// question only the owner can answer, Leeway
// (what you can spend and the money behind it), a payday nudge around one,
// the paycheck plan (what to pay before payday and what it gets you), the best
// moves outside the paycheck, then the cards the owner arranges, by default every account, the bills due by payday,
// the latest activity and a row with each tab's summary. Heads up and Leeway
// are drawn here, fixed, so nothing urgent can be hidden or moved down; the
// rest can be added, hidden, resized and reordered. Home is always now:
// looking back at an earlier period is Spending's job.

import { useState } from 'react'
import { useAction } from '../api/hooks'
import { useUpdateSettings } from '../api/settings'
import { Shell } from '../components/Shell'
import { ErrorNote, Icon, Loading } from '../components/ui'
import { useApp } from '../lib/app'
import { TRIAL } from '../routes'
import { AlertsWidget } from '../widgets/Alerts'
import { Board } from '../widgets/Board'
import { LeewayWidget } from '../widgets/Leeway'
import {
  addableTypes,
  addWidget,
  DEFAULT_LAYOUT,
  drawable,
  WIDGET_LIBRARY,
  type Widget,
} from '../widgets/library'
import { HomeMoves } from './overview/HomeMoves'
import { HomePlan } from './overview/HomePlan'
import { PaydayNotice } from './overview/PaydayNotice'
import { PlanQuestionOnHome } from './plan/cards/PlanQuestion'

export function Overview() {
  const { settings } = useApp()
  const [editing, setEditing] = useState(false)
  const budget = useAction('get_budget', { offset: 0 })
  const update = useUpdateSettings()
  // Every change is made to the full saved list, so the fixed Leeway and
  // Heads up keep their place in it.
  const all = settings.dashboard.widgets
  const saveWidgets = (next: Widget[]) => update.mutate({ dashboard: { widgets: next } })
  // Hidden cards show, faded, only while editing.
  const shown = drawable(all).filter((widget) => widget.visible || editing)

  return (
    <Shell
      actions={
        <button
          type="button"
          className="btn hide-sm"
          aria-pressed={editing}
          onClick={() => setEditing(!editing)}
        >
          <Icon name="sliders" size={16} />
          {editing ? 'Done' : 'Edit layout'}
        </button>
      }
    >
      <h1 className="visually-hidden">Home</h1>
      <ErrorNote error={update.error} />
      {budget.error && <ErrorNote error={budget.error} />}
      {!budget.data ? (
        <Loading />
      ) : (
        <>
          <AlertsWidget budget={budget.data} />
          {!editing && <PlanQuestionOnHome />}
          <LeewayWidget budget={budget.data} />
          {!editing && <PaydayNotice />}
          {!editing && <HomePlan />}
          {!editing && <HomeMoves />}
          {!editing && (
            // A plain link, as the trial starts the router anew (lib/look.ts).
            <a href={TRIAL} className="linkbtn small tap">
              Try the new Leeway
            </a>
          )}
          {editing && <EditingNote reset={() => saveWidgets(DEFAULT_LAYOUT)} />}
          <Board
            all={all}
            shown={shown}
            editing={editing}
            budget={budget.data}
            save={saveWidgets}
          />
          {editing && <AddCards all={all} save={saveWidgets} />}
        </>
      )}
    </Shell>
  )
}

/** While editing: what can change, and the way back to the map's order. */
function EditingNote({ reset }: { reset: () => void }) {
  return (
    <div className="card soft stack-sm">
      <p className="small">
        Move, resize or hide the cards below. Heads up and your leeway stay at the top. Your layout
        saves as you go.
      </p>
      <span className="row">
        <button type="button" className="btn" onClick={reset}>
          Reset layout
        </button>
      </span>
    </div>
  )
}

/** While editing: a button for each card not on Home yet. */
function AddCards({ all, save }: { all: Widget[]; save: (widgets: Widget[]) => void }) {
  const addable = addableTypes(all)
  if (addable.length === 0) return null
  return (
    <div className="card stack-sm add-widget">
      <p className="muted">Add a card</p>
      <div className="row wrap">
        {addable.map((type) => (
          <button
            key={type}
            type="button"
            className="chip"
            onClick={() => save(addWidget(all, type))}
          >
            + {WIDGET_LIBRARY[type]!.name}
          </button>
        ))}
      </div>
    </div>
  )
}
