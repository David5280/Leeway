// Splitting a transaction across categories, as in a grocery run that was
// partly household things. The details show a split as one strip, the rest
// under the transaction's own category and each part under its own; the
// editor carves parts out and draws the strip as they are typed.

import { useState } from 'react'
import type { Category, Transaction } from '../../api/client'
import { useActionMutation } from '../../api/hooks'
import { ShareRows, ShareStrip } from '../../components/charts/ShareStrip'
import { Money } from '../../components/design/Money'
import { ErrorNote, Icon } from '../../components/ui'
import { useApp } from '../../lib/app'
import { typedAmount } from '../../lib/money'
import { byName } from '../../lib/sort'
import { MAX_PARTS, NO_CATEGORY, readDraft, splitStrip, type DraftPart } from './splitParts'

/** The split in the details: its strip and parts, or a way to start one. */
export function SplitSummary({
  tx,
  categories,
  onEdit,
}: {
  tx: Transaction
  categories: readonly Category[]
  onEdit: () => void
}) {
  if (tx.splits.length === 0) {
    return (
      <button type="button" className="sheet-choice" onClick={onEdit}>
        <Icon name="receipt" size={18} />
        <span className="sheet-choice-text">
          <span className="sheet-choice-name">Split across categories</span>
          <span className="sheet-choice-sub">File part of it somewhere else</span>
        </span>
      </button>
    )
  }
  const parts = splitStrip(tx, tx.splits, categories)
  return (
    <div className="split-summary" aria-label="Split">
      <ShareStrip parts={parts} />
      <ShareRows parts={parts} />
      <button type="button" className="linkbtn small" onClick={onEdit}>
        Change the split
      </button>
    </div>
  )
}

/** The split editor: parts carved out of the whole, the rest left in its own category. */
export function SplitEditor({
  tx,
  categories,
  onDone,
}: {
  tx: Transaction
  categories: readonly Category[]
  onDone: () => void
}) {
  const { settings } = useApp()
  const split = useActionMutation('split_transaction')
  const [drafts, setDrafts] = useState<DraftPart[]>(() =>
    tx.splits.length > 0
      ? tx.splits.map((part) => ({
          categoryId: part.categoryId,
          amount: typedAmount(Math.abs(part.amountCents)),
        }))
      : [{ categoryId: null, amount: '' }],
  )
  const read = readDraft(tx.amountCents, drafts)
  const choices = byName(
    categories.filter((c) => c.kind !== 'transfer'),
    settings.locale,
  )

  const change = (at: number, patch: Partial<DraftPart>) =>
    setDrafts(drafts.map((draft, i) => (i === at ? { ...draft, ...patch } : draft)))
  const save = (parts: Transaction['splits']) =>
    split.mutate({ id: tx.id, parts }, { onSuccess: onDone })

  return (
    <section className="sheet-section split-editor" aria-label="Split across categories">
      <h3 className="sheet-section-title">Split across categories</h3>
      <p className="small muted">
        Carve parts out of <Money cents={Math.abs(tx.amountCents)} />. What is left stays in{' '}
        {categories.find((c) => c.id === tx.categoryId)?.name ?? 'its own category'}.
      </p>
      {!read.problem && <ShareStrip parts={splitStrip(tx, read.parts, categories)} />}
      <ol className="split-rows">
        {drafts.map((draft, at) => (
          <li key={at} className="split-row">
            <select
              className="input"
              aria-label={`Category for part ${at + 1}`}
              value={draft.categoryId ?? ''}
              onChange={(event) => change(at, { categoryId: event.target.value || null })}
            >
              <option value="">{NO_CATEGORY}</option>
              {choices.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <input
              className="input split-amount"
              inputMode="decimal"
              aria-label={`Amount for part ${at + 1}`}
              placeholder="0.00"
              value={draft.amount}
              onChange={(event) => change(at, { amount: event.target.value })}
            />
            <button
              type="button"
              className="btn ghost small"
              aria-label={`Remove part ${at + 1}`}
              onClick={() => setDrafts(drafts.filter((_, i) => i !== at))}
            >
              <Icon name="close" size={16} />
            </button>
          </li>
        ))}
      </ol>
      {drafts.length < MAX_PARTS && (
        <button
          type="button"
          className="linkbtn small"
          onClick={() => setDrafts([...drafts, { categoryId: null, amount: '' }])}
        >
          Add a part
        </button>
      )}
      {read.problem && <p className="small muted">{read.problem}</p>}
      <div className="split-actions">
        <button
          type="button"
          className="btn primary"
          disabled={split.isPending || read.problem !== null}
          onClick={() => save(read.parts)}
        >
          {drafts.length > 0 ? 'Save split' : 'Keep it whole'}
        </button>
        <button type="button" className="btn ghost" onClick={onDone}>
          Cancel
        </button>
      </div>
      <ErrorNote error={split.error} />
    </section>
  )
}
