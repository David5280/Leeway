// Two files in one folder whose names differ only in case, like Trim.tsx and
// trim.ts, are one name to a Mac's or a Windows disk: an import of one can
// find the other there, while every check here on Linux still passes.

import { describe, expect, it } from 'vitest'

const bare = (path: string) => path.replace(/\.(tsx?|css)$/, '')

describe('file names', () => {
  it('never differ only in case', () => {
    const names = [...new Set(Object.keys(import.meta.glob('./**/*.{ts,tsx,css}')).map(bare))]
    expect(names.length).toBeGreaterThan(500)
    const seen = new Map<string, string>()
    const clashes = names.filter((name) => {
      const same = seen.get(name.toLowerCase())
      seen.set(name.toLowerCase(), name)
      return same !== undefined
    })
    expect(clashes).toEqual([])
  })
})
