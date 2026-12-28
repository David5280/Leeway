// What of the owner's own can be behind a cost that went up: the bank shows
// the price and never why, so every screen that names a rise allows for it.

import type { Output } from '../api/client'

const CHANGES: Record<Output<'get_shop_around'>[number]['kind'], string> = {
  insurance: 'a different car or more cover',
  internet: 'a faster plan',
  phone: 'another line or a new phone',
}

export const ownChangeText = (kind: keyof typeof CHANGES): string =>
  `Part of that can be a change you made, like ${CHANGES[kind]}.`
