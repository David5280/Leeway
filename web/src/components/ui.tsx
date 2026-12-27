// Small shared building blocks: icons, switches, progress bars, notices.

import type { CSSProperties, ReactNode } from 'react'
import { Helm } from './design/Helm'
import { ICONS, type IconName } from './icons'

export { AUTH_LOGO_SIZE, Logo } from './Logo'

export type { IconName }

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  )
}

export function Dot({ color, dashed = false }: { color?: string | null; dashed?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={dashed || !color ? 'dot dashed' : 'dot'}
      style={color ? { background: color } : undefined}
    />
  )
}

export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      className="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    />
  )
}

/** About how many characters of option labels fit across a phone in one row. */
const ONE_ROW_CHARACTERS = 26

/**
 * How many columns a segmented control takes on a phone (styles.css), so its
 * options sit in even rows: all in one row when the labels fit, otherwise rows
 * of at most three, so four make two rows of two, never three and one alone.
 * A label wraps inside its option, so fewer columns are taken while its
 * longest word would not fit across one, down to one option a row.
 */
export function phoneColumns(labels: readonly string[]): number {
  const characters = labels.reduce((sum, label) => sum + label.length, 0)
  const most =
    characters <= ONE_ROW_CHARACTERS
      ? labels.length
      : Math.ceil(labels.length / Math.ceil(labels.length / 3))
  const longestWord = Math.max(
    0,
    ...labels.flatMap((label) => label.split(/\s+/).map((word) => word.length)),
  )
  const fits = (columns: number) =>
    columns === 1 || (labels.length % columns !== 1 && longestWord * columns <= ONE_ROW_CHARACTERS)
  let columns = most
  while (!fits(columns)) columns -= 1
  return columns
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T
  /** An option marked disabled shows but cannot be picked, like a range with nothing more to show. */
  options: readonly { value: T; label: string; disabled?: boolean }[]
  onChange: (value: T) => void
  label: string
}) {
  const style = {
    '--columns': phoneColumns(options.map((option) => option.label)),
  } as CSSProperties
  return (
    <div className="seg" role="group" aria-label={label} style={style}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          disabled={option.disabled}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

/** A labeled row in a settings list: what it is on the left, the control on the right. */
export function Setting({
  label,
  hint,
  hintId,
  children,
}: {
  label: string
  hint?: ReactNode
  /** The hint's id, for the control to name with aria-describedby so a screen reader reads it. */
  hintId?: string
  children: ReactNode
}) {
  return (
    <div className="setting">
      <span className="setting-label">
        {label}
        {hint && <small id={hintId}>{hint}</small>}
      </span>
      {children}
    </div>
  )
}

/**
 * How a screen reader meets a bar: by its name, amounts spelled out
 * ("Groceries: $40"), or not at all when it is `decorative`, a picture of
 * figures the words beside it already say, as inside a card's link.
 */
type ProgressName = { 'aria-label': string; decorative?: never } | { decorative: true }

/**
 * A budget bar: how much is used, with an optional marker for where steady
 * spending would be today. `reserved` adds a striped stretch after the fill
 * for money held back but not yet spent, like a goal's share of the budget.
 */
export function Progress({
  percent,
  color = 'var(--accent)',
  marker,
  thick = false,
  reserved = 0,
  ...name
}: {
  percent: number
  color?: string
  marker?: number | null
  thick?: boolean
  reserved?: number
} & ProgressName) {
  const clamped = Math.max(0, Math.min(100, percent))
  const held = Math.max(0, Math.min(100 - clamped, reserved))
  return (
    <div className={thick ? 'track thick' : 'track'} {...progressRole(name, clamped)}>
      <div className="fill" style={{ width: `${clamped}%`, background: color }} />
      {held > 0 && (
        <div className="fill reserved" style={{ left: `${clamped}%`, width: `${held}%` }} />
      )}
      {marker !== null && marker !== undefined && (
        <div className="tick" style={{ left: `${Math.max(0, Math.min(100, marker))}%` }} />
      )}
    </div>
  )
}

/** A bar's role and value for a screen reader, or hidden from it when decorative. */
function progressRole(name: ProgressName, percent: number) {
  if ('decorative' in name) return { 'aria-hidden': true }
  return {
    role: 'progressbar',
    'aria-label': name['aria-label'],
    'aria-valuemin': 0,
    'aria-valuemax': 100,
    'aria-valuenow': Math.round(percent),
  }
}

export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null
  const message = error instanceof Error ? error.message : 'Something went wrong.'
  return (
    <p className="notice error" role="alert">
      {message}
    </p>
  )
}

/**
 * Why something could not load, with a way to ask for it again. onRetry gets
 * the button pressed, which may be gone once the retry starts, so the caller
 * can tell where focus should go next.
 */
export function RetryNote({
  error,
  onRetry,
}: {
  error: unknown
  onRetry: (button: HTMLButtonElement) => void
}) {
  if (!error) return null
  return (
    <div className="stack-sm">
      <ErrorNote error={error} />
      <div className="row">
        <button type="button" className="btn" onClick={(e) => onRetry(e.currentTarget)}>
          Try again
        </button>
      </div>
    </div>
  )
}

/** The wheel steering back and forth beside what is loading; `size` is the wheel's. */
export function Loading({ label = 'Loading', size }: { label?: string; size?: number }) {
  return (
    <div className="row muted" role="status">
      <Helm size={size} />
      {label}
    </div>
  )
}

/**
 * What to show until a screen's data is in: why it could not load, or a
 * steering wheel while it still might. Every screen waits the same way.
 */
export function LoadingOrError({ error, label }: { error: unknown; label?: string }) {
  return error ? <ErrorNote error={error} /> : <Loading label={label} />
}
