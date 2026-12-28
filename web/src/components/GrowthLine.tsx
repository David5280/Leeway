// How an investment account has done, in one sentence: what it has grown by,
// beside what was put in, and how much of that was dividends. Money put in is
// never growth. The same words in both looks.

import type { Growth } from '../../../server/src/domain/investments/growth'
import { useApp } from '../lib/app'
import { longDate } from '../lib/format'
import { percentText } from '../lib/money'
import { Money } from './design/Money'

export function GrowthLine({ growth }: { growth: Growth }) {
  const { locale } = useApp().settings
  const { growthCents, percent, putInCents, incomeCents, since } = growth
  return (
    <>
      {growthCents < 0 ? 'Down' : 'Up'}{' '}
      <b>
        <Money cents={Math.abs(growthCents)} tone={growthCents < 0 ? 'neutral' : 'in'} />
        {percent !== null && ` (${percentText(Math.abs(percent), locale)})`}
      </b>{' '}
      on the <Money cents={putInCents} /> you put in, since {longDate(since, locale)}.
      {incomeCents > 0 && (
        <>
          {' '}
          Dividends and interest made <Money cents={incomeCents} /> of it.
        </>
      )}
    </>
  )
}
