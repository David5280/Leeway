// The owner's names (settings.yourNames): their own name first, as they
// typed it, then other ways a payment app wrote it that they said were them
// ("This was me" on a payment). A payment to or from one moves their own money.

/** The owner's names with their own name, the first, set to what they typed; an empty one takes it out. */
export function withYourName(names: readonly string[], typed: string): string[] {
  const name = typed.trim()
  const others = names.slice(1)
  return name ? [name, ...others] : others
}

/** The owner's names without one of the other ways an app wrote it. */
export const withoutName = (names: readonly string[], index: number): string[] =>
  names.filter((_, i) => i !== index)
