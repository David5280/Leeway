// The starting wheel's state (startCover.tsx): it goes when the page holding
// it is ready, or as soon as the first screen is in place if nothing holds it.

import { describe, expect, it, vi } from 'vitest'
import { createStartCover } from './startCover'

describe('the starting wheel', () => {
  it('goes as soon as the first screen is in place when no page holds it', () => {
    const cover = createStartCover()
    const changed = vi.fn()
    cover.subscribe(changed)
    expect(cover.done()).toBe(false)
    cover.settle()
    expect(cover.done()).toBe(true)
    expect(changed).toHaveBeenCalledOnce()
  })

  it('stays while a page holds it, and goes once, when that page is ready', () => {
    const cover = createStartCover()
    const changed = vi.fn()
    const stop = cover.subscribe(changed)
    cover.hold()
    cover.settle()
    expect(cover.done()).toBe(false)
    cover.release()
    cover.release()
    expect(cover.done()).toBe(true)
    expect(changed).toHaveBeenCalledOnce()

    // No longer listening, nothing more is heard.
    stop()
    const later = createStartCover()
    later.subscribe(changed)()
    later.release()
    expect(changed).toHaveBeenCalledOnce()
  })
})
