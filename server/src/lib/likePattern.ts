// Searching text in SQL for exactly what someone typed.

/** An ILIKE pattern for text that contains `search`, with its own wildcards taken as plain characters. */
export function containing(search: string): string {
  return `%${search.replace(/[%_\\]/g, '\\$&')}%`
}
