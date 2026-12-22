// The one search box: a round field with a magnifying glass, used over the
// transactions and Ask Leeway's conversations.

import { Icon } from './ui'

export function SearchField({
  label,
  placeholder,
  value,
  onChange,
}: {
  /** What it searches, for screen readers: "Search transactions". */
  label: string
  placeholder: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <label className="search-field">
      <Icon name="search" size={16} />
      <input
        type="search"
        className="input"
        placeholder={placeholder}
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  )
}
