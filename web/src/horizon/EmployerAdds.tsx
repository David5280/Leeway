// What the owner's job adds for each dollar more they put into its retirement
// plan. Nothing Leeway reads shows it, and it can beat paying down any card,
// so it is asked right where the next dollar's uses are compared. One press
// answers it, and it can be changed there later.

import { useState } from 'react'
import { useUpdateSettings } from '../api/settings'
import { Money } from '../components/design/Money'
import { ErrorNote } from '../components/ui'
import { useApp } from '../lib/app'

/** The usual matches, in percent, which is also the cents added for each dollar. */
const USUAL = [25, 50, 75, 100]

export function EmployerAdds() {
  const adds = useApp().settings.employerAddsPercent
  const [asking, setAsking] = useState(adds === null)
  const save = useUpdateSettings()
  const answer = (employerAddsPercent: number) =>
    save.mutate({ employerAddsPercent }, { onSuccess: () => setAsking(false) })
  if (!asking) {
    return (
      <p className="hz-hint">
        {adds ? (
          <>
            Your job adds <Money cents={adds} precision="cents" /> for each <Money cents={100} />.
          </>
        ) : (
          'Your job adds nothing more.'
        )}{' '}
        <button type="button" className="hz-link" onClick={() => setAsking(true)}>
          Change
        </button>
      </p>
    )
  }
  return (
    <div className="hz-asks" role="group" aria-label="What your job adds">
      <p>
        For each <Money cents={100} /> more you put into your job’s retirement plan, how much does
        it add?
      </p>
      <button type="button" className="hz-chip" onClick={() => answer(0)}>
        Nothing more
      </button>
      {USUAL.map((cents) => (
        <button key={cents} type="button" className="hz-chip" onClick={() => answer(cents)}>
          <Money cents={cents} precision="cents" />
        </button>
      ))}
      <ErrorNote error={save.error} />
    </div>
  )
}
