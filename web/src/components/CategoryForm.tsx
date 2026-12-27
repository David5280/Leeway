// The form for adding or changing a category.

import { useState, type FormEvent } from 'react'
import type { Category, Input } from '../api/client'
import { useApp } from '../lib/app'
import { parseMoney } from '../lib/format'
import { typedAmount } from '../lib/money'
import { CATEGORY_COLORS } from '../lib/theme'
import { BANK_CATEGORIES, bankCategoryLabel } from './bankCategories'
import { ColorPicker } from './ColorPicker'
import { PercentInput } from './PercentInput'
import { ErrorNote, Segmented, Setting, Switch } from './ui'
import { AmountNote, useAmountField } from './AmountNote'
import { Money } from './design/Money'

export type CategoryFields = Required<Omit<Input<'create_category'>, 'icon'>>

const KINDS = [
  { value: 'expense', label: 'Spending' },
  { value: 'income', label: 'Income' },
  { value: 'transfer', label: 'Transfer' },
] as const

export const CADENCE_LABELS = {
  week: 'a week',
  biweek: 'every 2 weeks',
  semimonth: 'twice a month',
  month: 'a month',
  year: 'a year',
} as const

/** What a brand new category starts with. */
const NEW_CATEGORY: CategoryFields = {
  name: '',
  color: CATEGORY_COLORS[0][1],
  kind: 'expense',
  budgetCents: null,
  budgetCadence: 'month',
  warnAtPercent: null,
  trackPace: true,
  providerCategories: [],
  group: null,
}

/** The editable fields of a category, or the defaults for a new one. */
export function fieldsOf(category?: Category): CategoryFields {
  if (!category) return { ...NEW_CATEGORY, providerCategories: [] }
  const { name, color, kind, budgetCents, budgetCadence, warnAtPercent, trackPace, group } =
    category
  return {
    name,
    group,
    color,
    kind,
    budgetCents,
    budgetCadence,
    warnAtPercent,
    trackPace,
    providerCategories: [...category.providerCategories],
  }
}

/** Everything about a category in one form: used to add one and to change one. */
export function CategoryForm({
  category,
  groups = [],
  submitLabel,
  busy,
  error,
  onSubmit,
  onCancel,
  budgetLocked,
}: {
  category?: Category
  /** Group names already in use, offered while typing one. */
  groups?: string[]
  submitLabel: string
  busy: boolean
  error: unknown
  onSubmit: (fields: CategoryFields) => void
  onCancel?: () => void
  /**
   * Shows the budget without a way to change it, as on a past period's page:
   * budgets are today's, so a change there would change today's. Saving
   * keeps the budget as it is.
   */
  budgetLocked?: boolean
}) {
  const { settings } = useApp()
  const [fields, setFields] = useState(() => fieldsOf(category))
  const [amount, setAmount] = useState(
    // A $0 budget is a real budget, so only null means none.
    typedAmount(category?.budgetCents ?? null),
  )
  const [bankCode, setBankCode] = useState('')
  const set = (change: Partial<CategoryFields>) => setFields((f) => ({ ...f, ...change }))
  // A blank budget means none; one typed that can't be read, or a negative
  // one, must not save as none.
  const amountField = useAmountField(amount, { min: 0 })
  const badAmount = fields.kind !== 'transfer' && amountField.note !== null

  function submit(event: FormEvent) {
    event.preventDefault()
    onSubmit({ ...fields, budgetCents: fields.kind === 'transfer' ? null : parseMoney(amount) })
  }

  function addBankCode() {
    const code = bankCode.trim().toUpperCase().replace(/\s+/g, '_')
    if (code && !fields.providerCategories.includes(code)) {
      set({ providerCategories: [...fields.providerCategories, code] })
    }
    setBankCode('')
  }

  const expense = fields.kind === 'expense'
  return (
    <form
      className="stack"
      onSubmit={submit}
      aria-label={category ? 'Category settings' : 'New category'}
    >
      <label className="field">
        Name
        <input
          className="input"
          required
          maxLength={60}
          value={fields.name}
          onChange={(e) => set({ name: e.target.value })}
        />
      </label>
      <label className="field">
        Group
        <input
          className="input"
          maxLength={40}
          list="category-groups"
          placeholder="None, like Food and drink"
          value={fields.group ?? ''}
          // A blank group means none, so the category is listed on its own.
          onChange={(e) => set({ group: e.target.value.trim() ? e.target.value : null })}
        />
        <datalist id="category-groups">
          {groups.map((group) => (
            <option key={group} value={group} />
          ))}
        </datalist>
      </label>
      <Setting label="Kind" hint="Transfers move money between your own accounts and never count">
        <Segmented
          label="Kind"
          value={fields.kind}
          options={KINDS}
          onChange={(kind) => set({ kind })}
        />
      </Setting>
      {fields.kind !== 'transfer' &&
        (budgetLocked ? (
          <LockedBudget fields={fields} />
        ) : (
          <Setting label={expense ? 'Budget' : 'Expected'} hint="Leave blank to just track it">
            <div className="row wrap">
              <input
                className="input num"
                style={{ width: 110 }}
                inputMode="decimal"
                placeholder="None"
                aria-label="Budget amount"
                {...amountField.inputProps}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
              <select
                className="input"
                style={{ width: 'auto' }}
                aria-label="Budget cadence"
                value={fields.budgetCadence}
                onChange={(e) =>
                  set({ budgetCadence: e.target.value as CategoryFields['budgetCadence'] })
                }
              >
                {Object.entries(CADENCE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <AmountNote id={amountField.id} text={amountField.shown} />
            </div>
          </Setting>
        ))}
      {expense && (
        <>
          <Setting
            label="Warn me at"
            hint={`Blank uses your default, ${settings.defaultWarnAtPercent}%`}
          >
            <div className="row">
              <PercentInput
                label="Warn at percent"
                placeholder={String(settings.defaultWarnAtPercent)}
                value={fields.warnAtPercent}
                optional
                onChange={(warnAtPercent) => set({ warnAtPercent })}
              />
              %
            </div>
          </Setting>
          <Setting label="Track pace" hint="Turn off for bills paid once a month">
            <Switch
              label="Track pace"
              checked={fields.trackPace}
              onChange={(trackPace) => set({ trackPace })}
            />
          </Setting>
        </>
      )}
      <Setting label="Color">
        <ColorPicker value={fields.color} onChange={(color) => set({ color })} />
      </Setting>
      <div className="stack-sm">
        <span className="setting-label">
          Bank categories that land here
          <small>
            Transactions your bank files under these come here unless a rule says otherwise
          </small>
        </span>
        <div className="row wrap">
          {fields.providerCategories.map((code) => (
            <button
              key={code}
              type="button"
              className="chip"
              aria-label={`Remove ${bankCategoryLabel(code)}`}
              onClick={() =>
                set({ providerCategories: fields.providerCategories.filter((c) => c !== code) })
              }
            >
              {bankCategoryLabel(code)} ×
            </button>
          ))}
          <input
            className="input"
            style={{ width: 220 }}
            list="bank-categories"
            placeholder="Add a bank category"
            aria-label="Add a bank category"
            value={bankCode}
            onChange={(e) => setBankCode(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                addBankCode()
              }
            }}
            onBlur={addBankCode}
          />
          <datalist id="bank-categories">
            {BANK_CATEGORIES.map((code) => (
              <option key={code} value={code}>
                {bankCategoryLabel(code)}
              </option>
            ))}
          </datalist>
        </div>
      </div>
      <ErrorNote error={error} />
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        {onCancel && (
          <button type="button" className="btn ghost" onClick={onCancel}>
            Cancel
          </button>
        )}
        <button type="submit" className="btn primary" disabled={busy || badAmount}>
          {busy ? 'Saving' : submitLabel}
        </button>
      </div>
    </form>
  )
}

/** The budget as it stands, with no way to change it here (a past period's page). */
function LockedBudget({ fields }: { fields: CategoryFields }) {
  return (
    <Setting
      label={fields.kind === 'expense' ? 'Budget' : 'Expected'}
      hint="Budgets are today's, so they change on the current period"
    >
      <span className="num">
        {fields.budgetCents === null ? (
          'None'
        ) : (
          <>
            <Money cents={fields.budgetCents} /> {CADENCE_LABELS[fields.budgetCadence]}
          </>
        )}
      </span>
    </Setting>
  )
}
