// One conversation in the list: a press opens it, and its menu pins, renames
// or deletes it. Renaming and deleting take the row's place until settled,
// then focus comes back to the row.

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { CONVERSATION_TITLE_MAX } from '../../../../server/src/domain/chat/limits'
import { useActionMutation } from '../../api/hooks'
import { Menu } from '../../components/design/Menu'
import { ErrorNote, Icon } from '../../components/ui'
import type { Conversation } from './conversations'

type Doing = 'nothing' | 'renaming' | 'deleting'

export function ConversationRow({
  conversation,
  when,
  open,
  onOpen,
  onDeleted,
}: {
  conversation: Conversation
  /** When it was last used, like "Mon". */
  when: string
  /** Whether it is the one on screen. */
  open: boolean
  onOpen: () => void
  onDeleted: () => void
}) {
  const { id, title, pinned } = conversation
  const [doing, setDoing] = useState<Doing>('nothing')
  const pin = useActionMutation('update_chat_conversation')
  const row = useRef<HTMLButtonElement>(null)
  // Set as a rename or delete ends, so focus never moves when the list first draws.
  const returning = useRef(false)
  useEffect(() => {
    if (doing !== 'nothing' || !returning.current) return
    returning.current = false
    row.current?.focus()
  }, [doing])
  const done = () => {
    returning.current = true
    setDoing('nothing')
  }

  if (doing === 'renaming') return <Rename conversation={conversation} onDone={done} />
  if (doing === 'deleting') {
    return <SureDelete conversation={conversation} onKept={done} onDeleted={onDeleted} />
  }
  return (
    <li className="conversation" data-open={open || undefined}>
      <button
        ref={row}
        type="button"
        className="conversation-open"
        aria-current={open ? 'true' : undefined}
        onClick={onOpen}
      >
        <span className="conversation-title">{title}</span>
        <span className="conversation-when">{when}</span>
      </button>
      <Menu
        label={`More for ${title}`}
        buttonClassName="chat-bar-button"
        button={<Icon name="more" />}
        items={[
          {
            key: 'pin',
            label: pinned ? 'Unpin' : 'Pin',
            icon: <Icon name="pin" />,
            onSelect: () => pin.mutate({ id, pinned: !pinned }),
          },
          {
            key: 'rename',
            label: 'Rename',
            icon: <Icon name="pencil" />,
            onSelect: () => setDoing('renaming'),
          },
          {
            key: 'delete',
            label: 'Delete',
            icon: <Icon name="trash" />,
            onSelect: () => setDoing('deleting'),
          },
        ]}
      />
      {pin.error && <ErrorNote error={pin.error} />}
    </li>
  )
}

/** A field to rename it; Escape or Cancel leaves the name as it was. */
function Rename({ conversation, onDone }: { conversation: Conversation; onDone: () => void }) {
  const update = useActionMutation('update_chat_conversation')
  const [title, setTitle] = useState(conversation.title)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    update.mutate({ id: conversation.id, title }, { onSuccess: onDone })
  }
  return (
    <li className="conversation-doing">
      <form className="row wrap" onSubmit={submit} aria-label="Rename conversation">
        <input
          className="input"
          aria-label="Conversation name"
          maxLength={CONVERSATION_TITLE_MAX}
          value={title}
          // Opened by a press of Rename, so typing can start right away.
          autoFocus
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return
            // Taken here, so Ask Leeway's box stays open.
            event.preventDefault()
            onDone()
          }}
        />
        <button
          type="submit"
          className="btn small primary"
          disabled={update.isPending || !title.trim()}
        >
          Save
        </button>
        <button type="button" className="btn small ghost" onClick={onDone}>
          Cancel
        </button>
      </form>
      {update.error && <ErrorNote error={update.error} />}
    </li>
  )
}

/** Asks once more before deleting, with Keep, the safe choice, in focus. */
function SureDelete({
  conversation,
  onKept,
  onDeleted,
}: {
  conversation: Conversation
  onKept: () => void
  onDeleted: () => void
}) {
  const remove = useActionMutation('delete_chat_conversation')
  return (
    <li className="conversation-doing">
      <p>
        Delete <b>{conversation.title}</b>?
      </p>
      <div className="row">
        <button
          type="button"
          className="btn small"
          disabled={remove.isPending}
          onClick={() => {
            // Not mutate's own onSuccess: this row is gone by then, and it would never run.
            remove.mutateAsync({ id: conversation.id }).then(onDeleted, () => {})
          }}
        >
          Delete
        </button>
        <button type="button" className="btn small ghost" autoFocus onClick={onKept}>
          Keep
        </button>
      </div>
      {remove.error && <ErrorNote error={remove.error} />}
    </li>
  )
}
