// What to pay with as get_pay_with returns it: one card that carries a
// balance, one that is free until its statement is due, and checking.

import type { PayWith } from '../horizon/payWith'

export function payWith(fields: Partial<PayWith> = {}): PayWith {
  return {
    charging: [
      {
        accountId: 'old',
        name: 'Old card',
        aprPercent: 28,
        perHundredCents: 233,
        monthlyCents: 120_000,
        yearlyCents: 16_800,
      },
    ],
    free: [
      {
        accountId: 'everyday',
        name: 'Everyday card',
        monthlyCents: 60_000,
        statementCents: 180_000,
        payBy: '2026-04-04',
      },
    ],
    checking: true,
    yearlyCents: 16_800,
    ...fields,
  }
}
