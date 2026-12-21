// Keeps the last answer of slow, pure work, so reading it many times over the
// same input does the work once. Never a second source of truth: the answer
// is used only while the input reads exactly the same, and is worked out
// again the moment it does not.

/** Freezes a value all the way down, so no reader can change what the next one is given. */
function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value)
    Object.values(value).forEach(deepFreeze)
  }
  return value
}

/** `work`, which must be pure, remembering its last answer. The input must read whole as JSON. */
export function rememberLast<Input, Output>(
  work: (input: Input) => Output,
): (input: Input) => Output {
  let last: { key: string; output: Output } | null = null
  return (input) => {
    const key = JSON.stringify(input)
    if (last?.key !== key) last = { key, output: deepFreeze(work(input)) }
    return last.output
  }
}
