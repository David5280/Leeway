// What a bill pays off: a loan, whose balance net worth then asks for, or a
// lease, which only ends. Shown for a bill that reads like either or that has
// a last payment, so an everyday bill is never asked.

import {
  FINANCINGS,
  financingOf,
  paysOff,
  type Financing,
} from '../../../../server/src/domain/billFinancing'
import { Setting } from '../../components/ui'
import type { BillFields } from './BillForm'

const WORDS: Record<Financing, string> = { loan: 'A loan', lease: 'A lease', neither: 'Neither' }

export function PaysOffField({
  fields,
  onChange,
}: {
  fields: Pick<BillFields, 'name' | 'matchPattern' | 'financing' | 'lastDueOn'>
  onChange: (financing: Financing | null) => void
}) {
  if (!fields.financing && !fields.lastDueOn && !paysOff(fields)) return null
  // What its name says on its own, which is what leaving it unsaid goes by.
  const reads = financingOf({ ...fields, financing: null })
  return (
    <Setting label="Pays off">
      <select
        className="input"
        style={{ width: 'auto' }}
        aria-label="Pays off"
        value={fields.financing ?? ''}
        onChange={(event) => onChange((event.target.value || null) as Financing | null)}
      >
        <option value="">
          {reads === 'loan' || reads === 'lease' ? `${WORDS[reads]}, by its name` : 'Not said'}
        </option>
        {FINANCINGS.map((financing) => (
          <option key={financing} value={financing}>
            {WORDS[financing]}
          </option>
        ))}
      </select>
    </Setting>
  )
}
