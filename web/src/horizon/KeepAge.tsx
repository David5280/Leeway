// The press that makes an age tried the owner's plan. Until then nothing is kept.

import { useUpdateSettings } from '../api/settings'
import { ErrorNote } from '../components/ui'

export function KeepAge({ age }: { age: number }) {
  const save = useUpdateSettings()
  return (
    <>
      <button
        type="button"
        className="hz-button"
        disabled={save.isPending}
        onClick={() => save.mutate({ retirement: { retirementAge: age } })}
      >
        Plan to stop at {age}
      </button>
      <ErrorNote error={save.error} />
    </>
  )
}
