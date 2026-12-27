// The owner's list in their own order: the cards and every goal, each with
// the month it is done, and buttons to move it. Under it, what their order
// costs or saves against the plan's, said plainly.

import { Icon } from '../components/ui'
import { Money } from '../components/design/Money'
import { Link } from 'react-router-dom'
import { paths } from '../routes'
import { movedTo, type Horizon, type Outcome } from './outcome'
import { useDoneDate } from './picture/GoalsAhead'
import { entryName } from './picture/goalMarks'
import { Moved } from './Moved'
import { SinceThen } from './SinceThen'

export function GoalList({
  horizon,
  outcome,
  onOrder,
  onAdd,
}: {
  horizon: Horizon
  outcome: Outcome
  onOrder: (order: string[]) => void
  /** Opens a new goal's form where the page holds it; elsewhere a link leads to Plan's. */
  onAdd?: () => void
}) {
  const doneDate = useDoneDate(horizon.today)
  const { order, now } = outcome.ahead!
  const cost = (id: string) =>
    horizon.ahead!.facts.goals.find((goal) => goal.id === id)?.remainingCents
  return (
    <section className="hz-block" aria-labelledby="goal-list">
      <h2 id="goal-list">Your list, in your order</h2>
      <ol className="hz-goals">
        {order.map((id, index) => {
          const name = entryName(horizon, id)
          const cents = cost(id)
          const month = now.doneIn[id] ?? null
          return (
            <li key={id}>
              <span className="hz-goal-name">
                {name}
                {cents !== undefined && (
                  <small>
                    <Money cents={cents} /> to go
                  </small>
                )}
                {/* Only the plan was kept, so an order being tried has nothing to compare with. */}
                {!outcome.changed && <SinceThen horizon={horizon} id={id} />}
              </span>
              <strong>{month === 0 ? 'Done' : doneDate(month)}</strong>
              <MoveButton
                label={`Move ${name} up`}
                icon="up"
                disabled={index === 0}
                onClick={() => onOrder(movedTo(order, id, index - 1))}
              />
              <MoveButton
                label={`Move ${name} down`}
                icon="down"
                disabled={index === order.length - 1}
                onClick={() => onOrder(movedTo(order, id, index + 1))}
              />
            </li>
          )
        })}
      </ol>
      <p className="hz-hint">
        {outcome.changed ? (
          <>
            Your way: <Moved horizon={horizon} outcome={outcome} />
          </>
        ) : (
          <>
            This way costs <Money cents={now.interestCents} /> of interest from here.
          </>
        )}
      </p>
      {onAdd ? (
        <button type="button" className="hz-link" onClick={onAdd}>
          Save for something new
        </button>
      ) : (
        <Link to={paths.horizonPlan({ new: 'purchase' })} className="hz-link">
          Save for something new
        </Link>
      )}
    </section>
  )
}

function MoveButton({
  label,
  icon,
  disabled,
  onClick,
}: {
  label: string
  icon: 'up' | 'down'
  disabled: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className="hz-move"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} size={18} />
    </button>
  )
}
