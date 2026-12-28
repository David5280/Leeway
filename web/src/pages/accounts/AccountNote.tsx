// The owner's own words about an account, such as the old 401(k) an IRA was
// rolled over from, so money that changed names can still be found. Shown
// with the account, and written on its own page.

import { useState, type FormEvent } from 'react'
import type { Account } from '../../api/client'
import { useActionMutation } from '../../api/hooks'
import { ErrorNote } from '../../components/ui'

/** As long as the server keeps (accountPatchSchema). */
const LONGEST = 120

export function AccountNote({ account }: { account: Account }) {
  const [writing, setWriting] = useState(false)
  if (writing) return <NoteForm account={account} onDone={() => setWriting(false)} />
  return (
    <p className="small muted">
      {account.note && `${account.note} `}
      <button type="button" className="linkbtn small tap" onClick={() => setWriting(true)}>
        {account.note ? 'Change' : 'Say where this money came from'}
      </button>
    </p>
  )
}

function NoteForm({ account, onDone }: { account: Account; onDone: () => void }) {
  const [text, setText] = useState(account.note ?? '')
  const update = useActionMutation('update_account')
  function submit(event: FormEvent) {
    event.preventDefault()
    update.mutate({ id: account.id, note: text.trim() || null }, { onSuccess: onDone })
  }
  return (
    <form className="stack-sm" onSubmit={submit} aria-label="Where this money came from">
      <input
        className="input"
        aria-label="A few words about it"
        placeholder="Like: rolled over from my old 401(k)"
        maxLength={LONGEST}
        // The owner just asked to write it.
        autoFocus
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <ErrorNote error={update.error} />
      <span className="row">
        <button type="submit" className="btn primary" disabled={update.isPending}>
          Save
        </button>
        <button type="button" className="btn ghost" onClick={onDone}>
          Cancel
        </button>
      </span>
    </form>
  )
}
