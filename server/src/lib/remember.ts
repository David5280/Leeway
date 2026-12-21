// Keeps the latest answers of slow, pure work, so reading one many times over
// the same input does the work once. Never a second source of truth: an
// answer is used only while the input reads exactly the same, and is worked
// out again the moment it does not.

/** Freezes a value all the way down, so no reader can change what the next one is given. */
function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value)
    Object.values(value).forEach(deepFreeze)
  }
  return value
}

/**
 * `work`, which must be pure, remembering its last `most` answers: only the
 * latest unless told otherwise. The input must read whole as JSON.
 */
export function remember<Input, Output>(
  work: (input: Input) => Output,
  most = 1,
): (input: Input) => Output {
  const answers = new Map<string, Output>()
  return (input) => {
    const key = JSON.stringify(input)
    if (!answers.has(key)) {
      const answer = deepFreeze(work(input))
      // A Map keeps the order things were added in, so its first key is the oldest.
      if (answers.size >= most) answers.delete(answers.keys().next().value!)
      answers.set(key, answer)
    }
    return answers.get(key)!
  }
}
