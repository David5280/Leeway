import { expect, it } from 'vitest'
import { fundName } from './fundName'

it.each([
  ['Acme Street Trust - Acme Total Market Index Fund USD', 'Acme Total Market Index Fund'],
  ['Acme Trust - Acme Money Market Fund USD MNT', 'Acme Money Market Fund'],
  ['Pine Corp - ADR', 'Pine Corp - ADR'],
  ['Oak Trust', 'Oak Trust'],
])('says %s as %s', (name, short) => {
  expect(fundName(name)).toBe(short)
})
