// The blocks under Home's picture, arranged where they stand: press Arrange
// and each can be dragged, moved with its buttons, taken off, or joined by
// another. Every change is kept as it is made (settings.homeBlocks).

import { useState } from 'react'
import {
  DEFAULT_HOME_BLOCKS,
  HOME_BLOCKS,
  type HomeBlock,
} from '../../../../server/src/domain/homeBlocks'
import { useUpdateSettings } from '../../api/settings'
import { ErrorNote, Icon } from '../../components/ui'
import { useApp } from '../../lib/app'
import { movedTo } from '../outcome'
import { BLOCKS, type BlockProps } from './library'
import { Slot } from './Slot'

export function Blocks(props: BlockProps) {
  const { settings } = useApp()
  const save = useUpdateSettings()
  const [arranging, setArranging] = useState(false)
  // The block being dragged and the order it makes on its way; null once it is let go.
  const [dragged, setDragged] = useState<{ id: HomeBlock; order: HomeBlock[] } | null>(null)
  const kept = settings.homeBlocks
  const shown = dragged?.order ?? kept
  const keep = (homeBlocks: HomeBlock[]) => save.mutate({ homeBlocks })

  const letGo = () => {
    if (shown.join() !== kept.join()) keep(shown)
    setDragged(null)
  }
  return (
    <>
      <div className="hz-low">
        {shown.map((id, place) => (
          <Slot
            key={id}
            name={BLOCKS[id].name}
            arranging={arranging}
            dragged={dragged?.id === id}
            first={place === 0}
            last={place === shown.length - 1}
            onMove={(by) => keep(movedTo(shown, id, place + by))}
            onRemove={() => keep(shown.filter((one) => one !== id))}
            onDrag={() => setDragged({ id, order: shown })}
            onPass={() =>
              dragged && setDragged({ ...dragged, order: movedTo(shown, dragged.id, place) })
            }
            onLetGo={letGo}
          >
            {BLOCKS[id].draw(props)}
          </Slot>
        ))}
      </div>
      <div className="hz-arrange">
        <button
          type="button"
          className="hz-chip"
          aria-pressed={arranging}
          onClick={() => setArranging(!arranging)}
        >
          <Icon name={arranging ? 'check' : 'sliders'} size={16} />
          {arranging ? 'Done' : 'Arrange these'}
        </button>
        {arranging && <More shown={shown} onKeep={keep} />}
        <ErrorNote error={save.error} />
      </div>
    </>
  )
}

/** While arranging: every block not shown, to add at the end, and the way back to how Home first opens. */
function More({ shown, onKeep }: { shown: HomeBlock[]; onKeep: (blocks: HomeBlock[]) => void }) {
  return (
    <>
      {HOME_BLOCKS.filter((id) => !shown.includes(id)).map((id) => (
        <button key={id} type="button" className="hz-chip" onClick={() => onKeep([...shown, id])}>
          <Icon name="plus" size={16} />
          {BLOCKS[id].name}
        </button>
      ))}
      {shown.join() !== DEFAULT_HOME_BLOCKS.join() && (
        <button type="button" className="hz-chip" onClick={() => onKeep(DEFAULT_HOME_BLOCKS)}>
          Put back as they were
        </button>
      )}
    </>
  )
}
