// Ask Leeway on every screen: one conversation for the whole app, opened from
// its button (AskButton.tsx), a card pressed and held, or the "/" key, into a
// box in the bottom right corner (AskBox.tsx).
//
// It lives above the routes, so a question keeps streaming while the box is
// closed or the owner moves between screens, and a typed draft survives both.
// Two contexts keep typing cheap: the controls (open, close, which screen)
// change rarely and are read by every card; the talk (the draft, the answer
// streaming) changes with each key and is read only by the conversation.
//
// Which conversation is open is kept here too, so the box and the Chat page
// show the same one. Opening the box after a long break finds the one still
// going on, if any, rather than the one looked at before.
//
// Each page draws its own frame, so the button and box are drawn anew on
// every tab. What must outlast that is kept here: whether the box is open,
// how far it was scrolled, and whether focus goes back to the button.
// Without an AI key none of it exists: `available` is false everywhere.

import { useQueryClient } from '@tanstack/react-query'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
  type SetStateAction,
} from 'react'
import { useLocation } from 'react-router-dom'
import { useChatAvailable, type ScreenContext } from '../../api/chat'
import { CONVERSATION_BREAK_MS } from '../../../../server/src/domain/chat/limits'
import { chatKey, type OpenConversation } from '../../pages/chat/conversations'
import { useAsk, type Asking } from '../../pages/chat/useAsk'
import { useReloadHold } from '../../lib/update/useReloadHold'
import { paths } from '../../routes'
import { screenName } from './screens'

/** A card the next question is about, from a press and hold: its name and figure. */
export type CardAbout = NonNullable<ScreenContext['card']>

/** How the box was closed: focus goes back to the button unless the owner pressed something that takes it. */
export interface Closing {
  refocus?: boolean
}

export interface AskControls {
  /** Whether Ask Leeway is on: only with an AI key on the server. */
  available: boolean
  /** The screen's name, like "Plan", for the box and the question. */
  screen: string
  /** Whether this is the full Chat page, where the button steps aside. */
  onChatPage: boolean
  /** The box is open over the corner. Never on the full Chat page. */
  boxOpen: boolean
  /** Opens the box, about a card when given one, and moves focus to its question field. */
  open: (card?: CardAbout | null) => void
  /** Shrinks the box back into the button. The conversation, and any answer streaming, carry on. */
  close: (closing?: Closing) => void
  /** Called as a link in an answer is followed: the box closes, and focus goes to the new screen's button. */
  followLink: (to: string) => void
  /** Whether the button should take focus now that the box closed; true once per close. */
  claimRefocus: () => boolean
  /** How far the box's conversation was scrolled, kept across tabs; null until it is. */
  boxScroll: RefObject<number | null>
  /** Lets a page name itself more exactly, like "Category: Groceries". */
  nameScreen: (pathname: string, name: string) => void
}

export interface AskTalk extends Omit<Asking, 'ask'> {
  draft: string
  setDraft: (draft: string) => void
  /** The card the next question carries, if any. */
  about: CardAbout | null
  /** Asks about the screen alone, letting the card go. */
  forgetAbout: () => void
  /**
   * Sends a question with the screen (and card) it was asked from, in the
   * conversation on screen, or to start one (null).
   */
  ask: (question: string, conversationId: string | null) => void
  open: OpenConversation
  /** Opens another conversation, or a new one, as the owner chose. */
  goTo: (open: OpenConversation) => void
  /** Counts what goTo opened, so each is drawn afresh, at its end. */
  visit: number
  /** Says which conversation is open once that is known, leaving the screen as it is. */
  settle: (open: OpenConversation, usedAt?: number) => void
  /** Whether the question field should take focus once it is on screen. */
  wantsFocus: boolean
  /** Moves focus to the question field, once it is on screen. */
  askToType: () => void
  /** Called by the field once it has taken focus. */
  focused: () => void
}

const ControlsContext = createContext<AskControls | null>(null)
const TalkContext = createContext<AskTalk | null>(null)

/** The screen's name, unless the page gave a more exact one for this address. */
function useScreen(pathname: string) {
  const [named, setNamed] = useState<{ pathname: string; name: string } | null>(null)
  const nameScreen = useCallback((at: string, name: string) => setNamed({ pathname: at, name }), [])
  const screen = named?.pathname === pathname ? named.name : screenName(pathname)
  return { screen, nameScreen }
}

/**
 * Whether the box is open, and whether focus goes back to the button once it
 * closes. The box belongs to the screen it was opened on: moving to another
 * screen closes it in the same render as the move, so the old screen's
 * button never takes focus on its way out. The wish to refocus is a ref, not
 * state: the button that reads it may be the next screen's.
 */
function useBox(pathname: string, onChatPage: boolean) {
  const [openOn, setOpenOn] = useState<string | null>(null)
  const refocus = useRef(false)
  // Left behind by a move to another screen: forget it, so Back never reopens it.
  if (openOn !== null && openOn !== pathname) setOpenOn(null)

  const show = useCallback(() => setOpenOn(pathname), [pathname])
  const close = useCallback(({ refocus: back = true }: Closing = {}) => {
    refocus.current = back
    setOpenOn(null)
  }, [])
  const followLink = useCallback(
    (to: string) => {
      refocus.current = true
      // A link to this same screen moves nowhere, so it closes the box itself.
      if (to === pathname) setOpenOn(null)
    },
    [pathname],
  )
  const claimRefocus = useCallback(() => {
    const claimed = refocus.current
    refocus.current = false
    return claimed
  }, [])
  // The full Chat page is the conversation itself: no box over it.
  const boxOpen = openOn === pathname && !onChatPage
  return { boxOpen, show, close, followLink, claimRefocus }
}

/**
 * Which conversation is open, how far the box had it scrolled, and when it
 * was last used: after CONVERSATION_BREAK_MS, the next time the box opens
 * asks the server afresh which one is going on.
 */
function useOpenConversation() {
  const [open, setOpen] = useState<OpenConversation>('current')
  const [visit, setVisit] = useState(0)
  const usedAt = useRef(0)
  const boxScroll = useRef<number | null>(null)
  const client = useQueryClient()

  const used = useCallback(() => {
    usedAt.current = Date.now()
  }, [])
  const settle = useCallback((next: SetStateAction<OpenConversation>, at?: number) => {
    usedAt.current = at ?? Date.now()
    setOpen(next)
  }, [])
  const goTo = useCallback(
    (next: OpenConversation) => {
      used()
      // Another conversation opens at its end, not where the last one was scrolled.
      boxScroll.current = null
      setOpen(next)
      setVisit((count) => count + 1)
    },
    [used],
  )
  const refresh = useCallback(() => {
    if (Date.now() - usedAt.current < CONVERSATION_BREAK_MS) return
    void client.invalidateQueries({ queryKey: chatKey('current'), exact: true })
    goTo('current')
  }, [goTo, client])
  return { open, visit, goTo, settle, used, refresh, boxScroll }
}

export function AskProvider({ children }: { children: ReactNode }) {
  // Asked for by the shell on every screen; here it only listens (api/chat.ts).
  const available = useChatAvailable({ ask: false }) === true
  const location = useLocation()
  const { screen, nameScreen } = useScreen(location.pathname)
  const onChatPage = location.pathname === paths.chat()
  const { boxOpen, show, close, followLink, claimRefocus } = useBox(location.pathname, onChatPage)

  const [draft, setDraft] = useState('')
  const [about, setAbout] = useState<CardAbout | null>(null)
  const [wantsFocus, setWantsFocus] = useState(false)
  const { open: openNow, visit, goTo, settle, used, refresh, boxScroll } = useOpenConversation()
  const { ask: send, ...asking } = useAsk({
    // A question handed back returns to its field, in the conversation it was asked in.
    onFailed: (question, id) => {
      setDraft(question)
      settle(id ? { id } : 'new')
    },
    // One that was to start a conversation shows the one being answered instead.
    onBusy: (question, id) => {
      setDraft(question)
      settle(id ? { id } : 'current')
    },
    onStarted: (id) => settle((now) => (typeof now === 'object' ? now : { id })),
  })

  // A new build waits while a question is drafted or answered (lib/update/pageBusy.ts).
  useReloadHold(draft.trim() !== '' || asking.pending !== null)

  // Opening twice in a moment (a hold, then its context menu) only refocuses the field.
  const open = useCallback(
    (card: CardAbout | null = null) => {
      setAbout(card)
      setWantsFocus(true)
      // On the full Chat page "/" focuses its own field; there is no box to open.
      if (onChatPage) return
      refresh()
      show()
    },
    [onChatPage, show, refresh],
  )

  const controls = useMemo<AskControls>(
    () => ({
      available,
      screen,
      onChatPage,
      boxOpen: available && boxOpen,
      open,
      close,
      followLink,
      claimRefocus,
      boxScroll,
      nameScreen,
    }),
    [
      available,
      screen,
      onChatPage,
      boxOpen,
      open,
      close,
      followLink,
      claimRefocus,
      boxScroll,
      nameScreen,
    ],
  )

  // The full Chat page asks about no screen: it is the conversation itself.
  const context: ScreenContext | undefined = onChatPage
    ? undefined
    : { screen, ...(about ? { card: about } : {}) }
  const talk: AskTalk = {
    ...asking,
    draft,
    setDraft,
    about,
    forgetAbout: () => setAbout(null),
    ask: (question, conversationId) => {
      used()
      send(question, conversationId, context)
      setAbout(null)
    },
    open: openNow,
    goTo,
    visit,
    settle,
    wantsFocus,
    askToType: () => setWantsFocus(true),
    focused: () => setWantsFocus(false),
  }

  return (
    <ControlsContext.Provider value={controls}>
      <TalkContext.Provider value={talk}>{children}</TalkContext.Provider>
    </ControlsContext.Provider>
  )
}

/** Ask Leeway's controls, or null outside the provider (where it simply is not offered). */
export function useAskControls(): AskControls | null {
  return useContext(ControlsContext)
}

/**
 * Ask Leeway's controls when it is offered on this screen: with an AI key,
 * and not on the full Chat page, which is the conversation itself.
 */
export function useAskOffered(): AskControls | null {
  const ask = useAskControls()
  return ask?.available && !ask.onChatPage ? ask : null
}

/** The conversation's state; only inside the provider. */
export function useAskTalk(): AskTalk {
  const talk = useContext(TalkContext)
  if (!talk) throw new Error('useAskTalk must be used inside AskProvider')
  return talk
}

/**
 * Names the screen more exactly than its address can, like "Category:
 * Groceries", for the box and the questions asked from it. Nothing happens
 * until the name is known, or outside the provider.
 */
export function useScreenName(name: string | undefined): void {
  const nameScreen = useAskControls()?.nameScreen
  const { pathname } = useLocation()
  useEffect(() => {
    if (name) nameScreen?.(pathname, name)
  }, [nameScreen, pathname, name])
}
