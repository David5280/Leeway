// The starting wheel stays up until the first page is ready. While the app
// checks the server, the session and the settings there is nothing else to
// show; after that the first screen is built beneath the wheel, and a page in
// the app's frame (Shell.tsx) holds the wheel there until its data is in and
// it can show whole. A screen outside the frame, such as signing in, holds
// nothing, so the wheel goes as soon as that screen is in place. Once gone,
// it stays gone; a later page shows its own wheel in the frame.

import { createContext, useContext, useEffect, useLayoutEffect } from 'react'

/** The starting wheel's state, shared by the app and the first page beneath it. */
export interface StartCover {
  /** A page says it will release the wheel once it is ready. */
  hold: () => void
  /** The page is ready: the wheel goes. */
  release: () => void
  /** The first screen is in place: the wheel goes unless a page holds it. */
  settle: () => void
  done: () => boolean
  subscribe: (changed: () => void) => () => void
}

/** A starting wheel, up until released. */
export function createStartCover(): StartCover {
  let held = false
  let done = false
  const listeners = new Set<() => void>()
  const release = () => {
    if (done) return
    done = true
    listeners.forEach((changed) => changed())
  }
  return {
    hold: () => {
      held = true
    },
    release,
    settle: () => {
      if (!held) release()
    },
    done: () => done,
    subscribe: (changed) => {
      listeners.add(changed)
      return () => listeners.delete(changed)
    },
  }
}

/** The starting wheel, for the page beneath it; none outside the app. */
export const StartCoverContext = createContext<StartCover | null>(null)

/**
 * A page holds the starting wheel until it is `ready`. It says so in a
 * layout effect, which runs before the app's own (useSettleStart).
 */
export function useHoldStart(ready: boolean) {
  const cover = useContext(StartCoverContext)
  useLayoutEffect(() => {
    cover?.hold()
  }, [cover])
  useEffect(() => {
    if (ready) cover?.release()
  }, [cover, ready])
}

/** Once the first screen is `shown`, the wheel goes unless a page on it holds it. */
export function useSettleStart(cover: StartCover, shown: boolean) {
  useLayoutEffect(() => {
    if (shown) cover.settle()
  }, [cover, shown])
}
