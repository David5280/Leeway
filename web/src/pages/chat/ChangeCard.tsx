// A change Leeway offered under its answer: what it changes, line by line,
// and a tap to make it or leave it. The server keeps the change exactly as
// these lines describe it, so what is shown here is what runs, once.

import { useActionMutation } from '../../api/hooks'
import type { Output } from '../../api/client'
import { ErrorNote } from '../../components/ui'

export type Change = Output<'get_chat'>['changes'][number]

/** What a settled change says in place of its buttons. */
const SETTLED: Record<Exclude<Change['status'], 'offered'>, string> = {
  made: 'Done',
  declined: 'Left as it was',
}

export function ChangeCard({ change }: { change: Change }) {
  const make = useActionMutation('make_chat_change')
  const decline = useActionMutation('decline_chat_change')
  const busy = make.isPending || decline.isPending
  return (
    <section className="chat-change" aria-label={change.title}>
      <p className="chat-change-title">{change.title}</p>
      <dl className="chat-change-lines">
        {change.lines.map((line, index) => (
          // A label can repeat (two transactions), so the place keeps each line apart.
          <div key={index} className="row-between small">
            <dt className="muted">{line.label}</dt>
            <dd>{line.value}</dd>
          </div>
        ))}
      </dl>
      {change.status === 'offered' ? (
        <div className="row wrap chat-change-actions">
          <button
            type="button"
            className="btn primary small"
            disabled={busy}
            onClick={() => make.mutate({ id: change.id })}
          >
            Make this change
          </button>
          <button
            type="button"
            className="btn ghost small"
            disabled={busy}
            onClick={() => decline.mutate({ id: change.id })}
          >
            Not now
          </button>
        </div>
      ) : (
        <p className="small muted">{SETTLED[change.status]}</p>
      )}
      <ErrorNote error={make.error ?? decline.error} />
    </section>
  )
}
