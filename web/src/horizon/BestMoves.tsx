// "Money you could keep": the best moves outside the paycheck as bars on one
// scale, what the owner can do today in full color and what still takes an
// offer or a quote fainter (lib/bestMoves.ts). Not there with nothing worth doing.

import { Link } from 'react-router-dom'
import { useAction } from '../api/hooks'
import { Money } from '../components/design/Money'
import { useApp } from '../lib/app'
import { moveWords, worthSentence, type BestMove } from '../lib/bestMoves'
import { BEST_MOVES_TITLE } from '../lib/drills/bestMoves'

export function BestMoves() {
  const moves = useAction('get_best_moves').data ?? []
  if (moves.length === 0) return null
  const most = Math.max(...moves.map((move) => move.worthCents))
  return (
    <section className="hz-block" aria-labelledby="best-moves">
      <h2 id="best-moves">{BEST_MOVES_TITLE}</h2>
      <p className="hz-hint">
        Beyond what your paycheck does. Each stands on its own, so they don’t add up to one total.
      </p>
      <ul className="hz-bars hz-moves">
        {moves.map((move, index) => (
          <Move key={`${move.kind} ${index}`} move={move} most={most} />
        ))}
      </ul>
    </section>
  )
}

function Move({ move, most }: { move: BestMove; most: number }) {
  const { money } = useApp()
  const words = moveWords(move, money)
  return (
    <li className="hz-save">
      <Link to={words.to} className="hz-link">
        {words.name}
      </Link>
      <span aria-hidden="true">
        <span
          className={`hz-bar${move.takesAnOffer ? ' hz-longer' : ''}`}
          style={{ width: `${(move.worthCents / most) * 100}%` }}
        />
      </span>
      <strong>
        <Money cents={move.worthCents} />
      </strong>
      <span className="hz-bar-about">
        <b>{worthSentence(words)}</b> {words.about}
      </span>
    </li>
  )
}
