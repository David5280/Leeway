// Every class the rebuilt pages wear has a style, and one that page can count
// on: from the shared stylesheets, or from one a file in its own folder
// imports. A class styled only by another page's sheet would look right or
// wrong by which page was opened first.

import { readdirSync, readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

const HERE = 'src/horizon'
const SHARED = ['horizon.css', 'look.css']

const files = readdirSync(HERE, { recursive: true, encoding: 'utf8' }).map((name) =>
  join(HERE, name),
)
const read = (file: string) => readFileSync(file, 'utf8')
const matches = (text: string, pattern: RegExp) => [...text.matchAll(pattern)].map((one) => one[1]!)

/** The classes each stylesheet names. */
const styled = new Map(
  files
    .filter((file) => file.endsWith('.css'))
    .map((file) => [basename(file), new Set(matches(read(file), /\.(hz-[a-z-]*[a-z])/g))]),
)

/** The pages' own source, by the folder it is in. */
const folders = new Map<string, string[]>()
for (const file of files.filter((one) => one.endsWith('.tsx') && !one.endsWith('.test.tsx'))) {
  const folder = dirname(file)
  folders.set(folder, [...(folders.get(folder) ?? []), read(file)])
}

describe.each([...folders])('the classes in %s', (_, sources) => {
  const source = sources.join('\n')
  const sheets = [...SHARED, ...matches(source, /import '[^']*?([\w-]+\.css)'/g)]

  it('are all styled by a sheet it imports or shares', () => {
    // A name ending in a dash is finished in code (hz-tone-${tone}), so it can't be looked up.
    const worn = new Set(matches(source, /\b(hz-[a-z-]*[a-z])\b(?!-?\$\{)/g))
    const missing = [...worn].filter(
      (name) => !sheets.some((sheet) => styled.get(sheet)?.has(name)),
    )
    expect(missing).toEqual([])
  })
})
