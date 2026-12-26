// The place of one block under Home's picture. While the owner arranges, a
// bar over it names the block (it may have nothing to show today) and moves
// it: by dragging the bar over another block, or with its buttons, which a
// phone and a keyboard use.

import type { ReactNode } from 'react'
import { Icon } from '../../components/ui'

interface SlotProps {
  name: string
  arranging: boolean
  /** Whether this is the block being dragged. */
  dragged: boolean
  first: boolean
  last: boolean
  onMove: (by: -1 | 1) => void
  onRemove: () => void
  onDrag: () => void
  /** Another block is dragged over this one. */
  onPass: () => void
  onLetGo: () => void
  children: ReactNode
}

export function Slot({ children, ...props }: SlotProps) {
  const { arranging, dragged, onPass } = props
  return (
    <div
      className={`hz-slot ${dragged ? 'hz-dragged' : ''}`}
      onDragOver={(event) => {
        if (!arranging) return
        // Without this the browser shows that nothing can be dropped here.
        event.preventDefault()
        if (!dragged) onPass()
      }}
    >
      {arranging && <Bar {...props} />}
      {children}
    </div>
  )
}

function Bar({
  name,
  first,
  last,
  onMove,
  onRemove,
  onDrag,
  onLetGo,
}: Omit<SlotProps, 'children'>) {
  return (
    <div className="hz-slot-bar" draggable onDragStart={onDrag} onDragEnd={onLetGo}>
      <span>{name}</span>
      <BarButton
        icon="up"
        label={`Move ${name} earlier`}
        disabled={first}
        onPress={() => onMove(-1)}
      />
      <BarButton
        icon="down"
        label={`Move ${name} later`}
        disabled={last}
        onPress={() => onMove(1)}
      />
      <BarButton icon="close" label={`Take ${name} off Home`} onPress={onRemove} />
    </div>
  )
}

function BarButton({
  icon,
  label,
  disabled = false,
  onPress,
}: {
  icon: 'up' | 'down' | 'close'
  label: string
  disabled?: boolean
  onPress: () => void
}) {
  return (
    <button
      type="button"
      className="hz-move"
      aria-label={label}
      disabled={disabled}
      onClick={onPress}
    >
      <Icon name={icon} size={18} />
    </button>
  )
}
