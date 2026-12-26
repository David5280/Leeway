// One conversation on screen: what was said, the question field, how much of
// the day is used and what Leeway remembers.
//
// Laid out two ways: on the page, one column with the question field under
// the conversation; docked in Ask Leeway's box, the conversation scrolls on
// its own with the field (and the card asked about) held at the bottom.

import { useEffect, useRef, type RefObject } from 'react'
import type { Output } from '../../api/client'
import { useAskTalk, type AskTalk } from '../../components/ask/AskProvider'
import { ErrorNote, Icon, LoadingOrError } from '../../components/ui'
import { Composer } from './Composer'
import { Conversation } from './Conversation'
import { Remembered } from './Remembered'
import { Starters } from './Starters'
import type { Unanswered } from './useAsk'
import type { OpenChat } from './useConversation'
import { useFollowEnd } from './useFollowEnd'
import { useKeptScroll } from './useKeptScroll'
import { useNewestPicture } from './useNewestPicture'

/** Past this share of the day's allowance, Chat says how much is used. */
const ALLOWANCE_NOTE_AT = 0.75

/** Said while the server finishes a question asked before (from another visit or tab). */
export const STILL_ANSWERING = 'Still answering your last question. Ask again once it is done.'

/** Moves focus to the question field when asked to (the "/" key, the button or a card), once it is drawn. */
function useTakeFocus(input: RefObject<HTMLTextAreaElement | null>, talk: AskTalk, drawn: boolean) {
  const { wantsFocus, focused } = talk
  useEffect(() => {
    if (!wantsFocus || !drawn) return
    // After every effect of this render, so nothing focusing itself on open can take it back.
    queueMicrotask(() => input.current?.focus())
    focused()
  }, [wantsFocus, drawn, input, focused])
}

/** How much of the day's allowance is used, once most of it is. */
function AllowanceNote({ allowance }: { allowance: Output<'get_chat'>['allowance'] }) {
  const used = allowance.usedTokens / allowance.limitTokens
  if (used < ALLOWANCE_NOTE_AT) return null
  return (
    <p className="small muted">
      Chat has used {Math.min(100, Math.round(used * 100))}% of today&apos;s allowance.
    </p>
  )
}

/**
 * Why there is no answer yet: plain notes for a wait (an answer still on its
 * way, or the day's allowance used up), red only for a real problem.
 */
function Notes({ elsewhere, error }: { elsewhere: boolean; error: Unanswered | null }) {
  return (
    <>
      {elsewhere && <p className="notice">{STILL_ANSWERING}</p>}
      {error?.limit && <p className="notice">{error.message}</p>}
      {error && !error.limit && <ErrorNote error={new Error(error.message)} />}
    </>
  )
}

/** The card the next question is about, with a way to ask about the screen alone. */
function AboutCard({ talk }: { talk: AskTalk }) {
  if (!talk.about) return null
  const { label, figure } = talk.about
  return (
    <p className="ask-about">
      <span className="ask-about-text">
        About {label}
        {figure && <span className="muted"> · {figure}</span>}
      </span>
      <button
        type="button"
        className="ask-about-drop"
        aria-label={`Not about ${label}`}
        onClick={talk.forgetAbout}
      >
        <Icon name="close" size={14} />
      </button>
    </p>
  )
}

export function Talk({
  chat,
  placeholder,
  docked,
  keptScroll,
}: {
  chat: OpenChat
  /** What the empty field says, like "Ask about Payday". */
  placeholder?: string
  docked: boolean
  /** Where the docked conversation's scroll is kept between drawings (AskProvider). */
  keptScroll?: RefObject<number | null>
}) {
  const talk = useAskTalk()
  const { draft, setDraft, error, finished, ask } = talk
  const { data, conversation, messages, pending } = chat
  const end = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const drawn = data !== undefined
  const newestPicture = useNewestPicture(messages)
  // The next question takes the picture's place, so what is followed is always at the end.
  const picture = pending ? null : newestPicture
  // Changes with each new message and each piece of streamed text.
  const progress = `${messages.length}:${pending?.question}:${pending?.text.length}`
  useFollowEnd(end, progress)
  useTakeFocus(input, talk, drawn)
  // After useFollowEnd, so a kept scroll wins over the jump to the end on first drawing.
  const scroll = useKeptScroll(keptScroll, drawn)

  if (!data) return <LoadingOrError error={chat.error} />
  // An answer the server is writing that this page is not streaming.
  const elsewhere = data.answering && !talk.pending
  const busy = talk.pending !== null || data.answering
  const send = (question: string) => {
    setDraft('')
    ask(question, conversation?.id ?? null)
  }

  const said = (
    <>
      {messages.length === 0 && !pending ? (
        <Starters ask={send} busy={busy} />
      ) : (
        <Conversation
          messages={messages}
          changes={data.changes}
          pending={pending}
          picture={picture}
          wordsEnd={end}
        />
      )}
      <Notes elsewhere={elsewhere} error={error} />
    </>
  )
  const field = (
    <>
      <AboutCard talk={talk} />
      <Composer
        draft={draft}
        setDraft={setDraft}
        send={send}
        busy={busy}
        inputRef={input}
        placeholder={placeholder}
      />
    </>
  )
  const extras = (
    <>
      <AllowanceNote allowance={data.allowance} />
      <Remembered facts={data.facts} />
      {/* One stable place that announces each finished answer, once. */}
      <p className="visually-hidden" aria-live="polite">
        {finished}
      </p>
      {/* With a picture last, the end followed is where the words before it end. */}
      {!picture && <div ref={end} />}
    </>
  )

  if (docked) {
    return (
      <>
        <div className="chat-scroll" {...scroll}>
          {said}
          {extras}
        </div>
        <div className="chat-foot">{field}</div>
      </>
    )
  }
  return (
    <div className="chat-talk">
      {said}
      {field}
      {extras}
    </div>
  )
}
