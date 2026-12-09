// A transaction's tags in its sheet: the owner's own labels, like "vacation",
// that cut across categories. Each tag is a chip that can be taken off, and a
// box adds another, offering the tags already in use as you type. The server
// keeps a tag in lower case without a "#" (server/src/domain/tags.ts), so the
// chips show what was saved, not what was typed.

import { useState } from 'react'
import type { Transaction } from '../../api/client'
import { useAction, useActionMutation } from '../../api/hooks'
import { ErrorNote, Icon } from '../../components/ui'

/** At most this many tags on one transaction, as the server allows (MAX_TAGS in tags.ts). */
export const MAX_TAGS = 10

export function TagEditor({ tx }: { tx: Pick<Transaction, 'id' | 'tags'> }) {
  const save = useActionMutation('set_tags')
  const inUse = useAction('get_tag_totals', {}).data ?? []
  const [draft, setDraft] = useState('')
  const offered = inUse.map(({ tag }) => tag).filter((tag) => !tx.tags.includes(tag))
  const saveTags = (tags: string[]) => save.mutate({ id: tx.id, tags })

  const add = () => {
    if (!draft.trim()) return
    saveTags([...tx.tags, draft])
    setDraft('')
  }

  return (
    <section className="sheet-section" aria-label="Tags">
      <h3 className="sheet-section-title">Tags</h3>
      {tx.tags.length > 0 && (
        <ul className="tag-chips">
          {tx.tags.map((tag) => (
            <li key={tag} className="tag-chip">
              <Icon name="tag" size={12} />
              <span>{tag}</span>
              <button
                type="button"
                className="tag-chip-remove"
                aria-label={`Remove the tag ${tag}`}
                disabled={save.isPending}
                onClick={() => saveTags(tx.tags.filter((other) => other !== tag))}
              >
                <Icon name="close" size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {tx.tags.length < MAX_TAGS && (
        <form
          className="tag-add"
          onSubmit={(event) => {
            event.preventDefault()
            add()
          }}
        >
          <input
            className="input"
            aria-label="Add a tag"
            list={`tags-in-use-${tx.id}`}
            placeholder="Add a tag, like vacation"
            value={draft}
            maxLength={30}
            onChange={(event) => setDraft(event.target.value)}
          />
          <datalist id={`tags-in-use-${tx.id}`}>
            {offered.map((tag) => (
              <option key={tag} value={tag} />
            ))}
          </datalist>
          <button type="submit" className="btn" disabled={!draft.trim() || save.isPending}>
            Add
          </button>
        </form>
      )}
      <ErrorNote error={save.error} />
    </section>
  )
}
