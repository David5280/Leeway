// The rules that file transactions, listed on Activity, with a new one made in a sheet.

import { useState } from 'react'
import type { Category } from '../../api/client'
import { Sheet } from '../../components/design/Sheet'
import { RuleBuilder } from '../../components/rules/RuleBuilder'
import { RulesList } from '../../components/rules/RulesList'
import type { RuleDraft } from '../../components/rules/rules'
import { useApp } from '../../lib/app'
import { byName } from '../../lib/sort'

const NEW_RULE: RuleDraft = {
  field: 'merchant',
  matchType: 'contains',
  pattern: '',
  categoryId: null,
}

export function Rules({ categories }: { categories: Category[] }) {
  const { settings } = useApp()
  const [rule, setRule] = useState<RuleDraft | null>(null)
  return (
    <>
      <RulesList categories={categories} onNew={() => setRule(NEW_RULE)} />
      {rule && (
        <Sheet title="New rule" onClose={() => setRule(null)}>
          <RuleBuilder
            embedded
            initial={rule}
            categories={byName(categories, settings.locale)}
            onClose={() => setRule(null)}
          />
        </Sheet>
      )}
    </>
  )
}
