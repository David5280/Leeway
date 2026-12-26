// The "+" on Activity: adding a transaction by hand, in a sheet, or importing a file.

import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Category } from '../../api/client'
import { Menu } from '../../components/design/Menu'
import { Sheet } from '../../components/design/Sheet'
import { Icon } from '../../components/ui'
import { useApp } from '../../lib/app'
import { byName } from '../../lib/sort'
import { paths } from '../../routes'
import { AddTransaction } from './AddTransaction'

export function AddMenu({ categories }: { categories: Category[] }) {
  const { settings } = useApp()
  const navigate = useNavigate()
  const [adding, setAdding] = useState(false)
  return (
    <>
      <Menu
        label="Add or import"
        buttonClassName="iconbtn act-add"
        button={<Icon name="plus" />}
        items={[
          { key: 'add', label: 'Add by hand', onSelect: () => setAdding(true) },
          {
            key: 'import',
            label: 'Import a file',
            onSelect: () => navigate(paths.importTransactions()),
          },
        ]}
      />
      {adding && (
        <Sheet title="Add a transaction" onClose={() => setAdding(false)}>
          <AddTransaction
            categories={byName(categories, settings.locale)}
            onDone={() => setAdding(false)}
          />
        </Sheet>
      )}
    </>
  )
}
