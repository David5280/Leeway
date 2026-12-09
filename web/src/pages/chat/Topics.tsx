// Chat's conversations: a row of chips to move between the quick questions,
// a new topic and each kept topic (pinned ones first), the open topic's name
// with ways to pin, rename or delete it, and the button under a quick answer
// that turns it into a topic to keep talking about.

import { useState, type FormEvent, type ReactNode } from 'react'
import { TOPIC_TITLE_MAX } from '../../../../server/src/domain/chat/limits'
import { useActionMutation } from '../../api/hooks'
import { ErrorNote, Icon } from '../../components/ui'
import { AskTwice } from './StartOver'
import { sameTopic, type ChatTopic, type TopicChoice } from './topics'

function Chip({
  on,
  onClick,
  children,
}: {
  on: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      className="topic-chip"
      aria-current={on ? 'true' : undefined}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

/** Where to ask: quick questions, a new topic, or a kept topic, in the order the server lists them. */
export function TopicBar({
  topics,
  topic,
  choose,
}: {
  topics: readonly ChatTopic[]
  topic: TopicChoice
  choose: (topic: TopicChoice) => void
}) {
  return (
    <nav className="topic-bar" aria-label="Conversations">
      <Chip on={topic === 'quick'} onClick={() => choose('quick')}>
        Quick questions
      </Chip>
      <Chip on={topic === 'new'} onClick={() => choose('new')}>
        <Icon name="plus" size={14} />
        New topic
      </Chip>
      {topics.map(({ id, title, pinned }) => (
        <Chip key={id} on={sameTopic(topic, { id })} onClick={() => choose({ id })}>
          {pinned && <Icon name="pin" size={14} />}
          {pinned && <span className="visually-hidden">Pinned: </span>}
          <span className="topic-chip-title">{title}</span>
        </Chip>
      ))}
    </nav>
  )
}

/** A field to rename the topic; Escape or Cancel leaves the name as it was. */
function RenameForm({ topic, onDone }: { topic: ChatTopic; onDone: () => void }) {
  const update = useActionMutation('update_chat_topic')
  const [title, setTitle] = useState(topic.title)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    update.mutate({ id: topic.id, title }, { onSuccess: onDone })
  }
  return (
    <form className="row wrap topic-rename" onSubmit={submit} aria-label="Rename topic">
      <input
        className="input"
        aria-label="Topic name"
        maxLength={TOPIC_TITLE_MAX}
        value={title}
        // Opened by a press of Rename, so typing can start right away.
        autoFocus
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && onDone()}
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
      {update.error && <ErrorNote error={update.error} />}
    </form>
  )
}

/** The open topic's name, with ways to pin, rename or delete it. */
export function TopicTools({ topic, onDeleted }: { topic: ChatTopic; onDeleted: () => void }) {
  const update = useActionMutation('update_chat_topic')
  const remove = useActionMutation('delete_chat_topic')
  const [renaming, setRenaming] = useState(false)
  if (renaming) return <RenameForm topic={topic} onDone={() => setRenaming(false)} />
  return (
    <div className="row-between wrap topic-tools">
      <h2 className="topic-title">{topic.title}</h2>
      <span className="row">
        <button
          type="button"
          className="btn small ghost"
          disabled={update.isPending}
          onClick={() => update.mutate({ id: topic.id, pinned: !topic.pinned })}
        >
          <Icon name="pin" size={14} />
          {topic.pinned ? 'Unpin' : 'Pin'}
        </button>
        <button type="button" className="btn small ghost" onClick={() => setRenaming(true)}>
          Rename
        </button>
        <AskTwice
          label="Delete"
          question="Delete this topic?"
          busy={remove.isPending}
          onConfirm={() => remove.mutate({ id: topic.id }, { onSuccess: onDeleted })}
        />
      </span>
    </div>
  )
}

/**
 * Under the latest quick answer: moves it, with its question, into a topic
 * to keep talking about it. Nothing while the last message is no answer.
 */
export function FollowUp({
  last,
  onStarted,
}: {
  last: { id: string; role: string } | undefined
  onStarted: (topicId: string) => void
}) {
  const follow = useActionMutation('follow_up_chat')
  if (last?.role !== 'assistant') return null
  return (
    <li className="chat-line from-leeway">
      <button
        type="button"
        className="btn small ghost chat-follow-up"
        disabled={follow.isPending}
        onClick={() =>
          follow.mutate({ answerId: last.id }, { onSuccess: (topic) => onStarted(topic.id) })
        }
      >
        <Icon name="chat" size={14} />
        Talk more about this
      </button>
      {follow.error && <ErrorNote error={follow.error} />}
    </li>
  )
}
