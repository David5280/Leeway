// The conversation in Chat: the owner's questions on the right, Leeway's
// answers on the left (their links to screens made real, AnswerText.tsx),
// each with any change it offered under it (ChangeCard.tsx), the picture the
// newest one is about (horizon/answer), and the answer still arriving at the end. The log is marked busy while an answer streams; the finished answer is announced once, from Chat's own
// live region, not word by word from here.

import type { RefObject } from 'react'
import type { Output } from '../../api/client'
import { Helm } from '../../components/design/Helm'
import { AnswerPicture } from '../../horizon/answer/AnswerPicture'
import { AnswerText } from './AnswerText'
import { ChangeCard, type Change } from './ChangeCard'
import type { Pending } from './useAsk'

type Message = Output<'get_chat'>['messages'][number]

function Question({ text }: { text: string }) {
  return (
    <li className="chat-line from-owner">
      <p className="chat-bubble">{text}</p>
    </li>
  )
}

function Answer({ text, changes = [] }: { text: string; changes?: readonly Change[] }) {
  return (
    <li className="chat-line from-leeway">
      <div className="stack-sm">
        <p className="chat-answer">
          <AnswerText text={text} />
        </p>
        {changes.map((change) => (
          <ChangeCard key={change.id} change={change} />
        ))}
      </div>
    </li>
  )
}

/** What Leeway is doing before its first words: looking something up, or thinking. */
function Working({ tool }: { tool: string | null }) {
  return (
    <li className="chat-line from-leeway">
      <p className="chat-working" role="status">
        <Helm size={16} />
        {tool ? `${tool}…` : 'Thinking…'}
      </p>
    </li>
  )
}

export function Conversation({
  messages,
  changes,
  pending,
  picture,
  wordsEnd,
}: {
  messages: readonly Message[]
  changes: readonly Change[]
  pending: Pending | null
  /** The screen whose picture goes under the newest answer. */
  picture: string | null
  /** Where the newest answer's words end, when a picture follows them. */
  wordsEnd: RefObject<HTMLDivElement | null>
}) {
  const offeredIn = (id: string) => changes.filter((change) => change.messageId === id)
  return (
    <ol className="chat-log" aria-label="Conversation" aria-busy={pending !== null}>
      {messages.map((message) =>
        message.role === 'user' ? (
          <Question key={message.id} text={message.text} />
        ) : (
          <Answer key={message.id} text={message.text} changes={offeredIn(message.id)} />
        ),
      )}
      {picture && (
        <li>
          <div ref={wordsEnd} className="chat-words-end" />
          <AnswerPicture screen={picture} />
        </li>
      )}
      {pending && (
        <>
          <Question text={pending.question} />
          {pending.text && <Answer text={pending.text} />}
          {(!pending.text || pending.tool) && <Working tool={pending.tool} />}
        </>
      )}
    </ol>
  )
}
