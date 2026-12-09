// The owner's own rules for how Ask Leeway answers, like "Call me Dave" or
// "Keep answers short". Ask Leeway has built-in rules of its own, not shown
// here; where one of these covers the same thing, the owner's wins. Only the
// owner sets them, here, since they shape what Ask Leeway says.

import { useState, type FormEvent } from 'react'
import { CHAT_RULE_MAX_LENGTH, CHAT_RULES_MAX } from '../../../../server/src/domain/chat/limits'
import { useActionMutation } from '../../api/hooks'
import { ErrorNote } from '../../components/ui'
import { useApp } from '../../lib/app'
import { Section } from './Section'

/** A rule's text field, to add one or change one; empty text can't be saved. */
function RuleForm({
  start = '',
  label,
  saveLabel,
  busy,
  onSave,
  onCancel,
}: {
  start?: string
  label: string
  saveLabel: string
  busy: boolean
  onSave: (text: string, done: () => void) => void
  onCancel?: () => void
}) {
  const [text, setText] = useState(start)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    onSave(text.trim(), () => setText(''))
  }
  return (
    <form className="row wrap chat-rules-form" onSubmit={submit} aria-label={label}>
      <input
        className="input"
        maxLength={CHAT_RULE_MAX_LENGTH}
        placeholder="Like: Keep answers under 80 words"
        aria-label={label}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <button type="submit" className="btn primary" disabled={busy || !text.trim()}>
        {saveLabel}
      </button>
      {onCancel && (
        <button type="button" className="btn ghost" onClick={onCancel}>
          Cancel
        </button>
      )}
    </form>
  )
}

export function ChatRulesSection() {
  const rules = useApp().settings.ai.chatRules
  const save = useActionMutation('set_chat_rules')
  // The rule being changed, by its place in the list.
  const [editing, setEditing] = useState<number | null>(null)
  const saveRules = (next: string[], done?: () => void) =>
    save.mutate({ rules: next }, { onSuccess: done })

  return (
    <Section
      id="chat-rules"
      title="Your rules"
      hint="How Ask Leeway should answer you. It has rules of its own for clear, forward-looking advice; where one of yours covers the same thing, yours wins."
    >
      {rules.length > 0 && (
        <ol className="stack-sm chat-rules" aria-label="Your rules">
          {rules.map((rule, at) =>
            editing === at ? (
              <li key={at}>
                <RuleForm
                  start={rule}
                  label={`Change rule ${at + 1}`}
                  saveLabel="Save"
                  busy={save.isPending}
                  onSave={(text) => saveRules(rules.with(at, text), () => setEditing(null))}
                  onCancel={() => setEditing(null)}
                />
              </li>
            ) : (
              <li key={at} className="row-between">
                <span>{rule}</span>
                <span className="row">
                  <button
                    type="button"
                    className="btn ghost small"
                    aria-label={`Edit ${rule}`}
                    onClick={() => setEditing(at)}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn ghost small"
                    aria-label={`Remove ${rule}`}
                    disabled={save.isPending}
                    onClick={() => {
                      setEditing(null)
                      saveRules(rules.filter((_, i) => i !== at))
                    }}
                  >
                    Remove
                  </button>
                </span>
              </li>
            ),
          )}
        </ol>
      )}
      {rules.length < CHAT_RULES_MAX ? (
        <RuleForm
          label="Add a rule"
          saveLabel="Add"
          busy={save.isPending}
          onSave={(text, done) => saveRules([...rules, text], done)}
        />
      ) : (
        <p className="small muted">
          That&apos;s the most rules Ask Leeway keeps. Remove one to add another.
        </p>
      )}
      {save.error && <ErrorNote error={save.error} />}
    </Section>
  )
}
