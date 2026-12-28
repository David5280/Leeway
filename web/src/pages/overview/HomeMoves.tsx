// "Money you could keep" on Home: the best moves outside the paycheck, those
// to do today first, each with why and what it is worth (lib/bestMoves.ts). The
// paycheck plan above says where the pay goes; this is what else would leave
// the owner with more. Not there with nothing worth doing.

import { useAction } from '../../api/hooks'
import { Card } from '../../components/design/Card'
import { Money } from '../../components/design/Money'
import { SectionHead } from '../../components/design/SectionHead'
import { useApp } from '../../lib/app'
import { moveWords, type BestMove } from '../../lib/bestMoves'
import { BEST_MOVES_TITLE, bestMovesDrill } from '../../lib/drills/bestMoves'

/** The card shows the first few; its sheet has them all. */
const SHOWN = 3

export function HomeMoves() {
  const { money } = useApp()
  const [first, ...rest] = useAction('get_best_moves').data ?? []
  if (!first) return null
  return (
    <Card
      drill={bestMovesDrill([first, ...rest], money)}
      label={BEST_MOVES_TITLE}
      className="stack-sm"
    >
      <SectionHead icon="piggy" title={BEST_MOVES_TITLE} />
      <span className="playbook-rows">
        {[first, ...rest].slice(0, SHOWN).map((move, index) => (
          <MoveRow key={`${move.kind} ${index}`} move={move} />
        ))}
      </span>
      {rest.length >= SHOWN && (
        <span className="small muted">Tap for {rest.length + 1 - SHOWN} more.</span>
      )}
    </Card>
  )
}

function MoveRow({ move }: { move: BestMove }) {
  const { money } = useApp()
  const { name, about, worth } = moveWords(move, money)
  return (
    <span className="list-row">
      <span className="grow playbook-row-words">
        <span className="playbook-row-name">{name}</span>
        <span className="small muted">{about}</span>
      </span>
      <span className="home-step-amount">
        <b className="num">
          <Money cents={move.worthCents} tone={move.takesAnOffer ? 'neutral' : 'in'} />
        </b>
        <span className="small muted">{worth}</span>
      </span>
    </span>
  )
}
