// Why this much to each card: the paycheck counted down, job by job, to what
// is left for the cards, then each card in the order the money reaches it,
// with how much of what it owed is covered and why. A card that gets nothing
// shows too, with its reason. Every figure is the paycheck plan's own
// (get_payday_playbook's split and cards), so it can't differ from the steps
// in Every dollar's job, just above. Tapping it opens the math
// (lib/drills/cardShares.ts).

import type { CSSProperties } from 'react'
import { Card } from '../../../components/design/Card'
import { KeyFigure } from '../../../components/design/KeyFigure'
import { Money } from '../../../components/design/Money'
import { SectionHead } from '../../../components/design/SectionHead'
import { useApp } from '../../../lib/app'
import { cardSharesDrill } from '../../../lib/drills/cardShares'
import { dayLabel } from '../../../lib/format'
import { percentText } from '../../../lib/money'
import {
  cardsPercent,
  coversWords,
  orderWords,
  paidPercent,
  savesWords,
  takenBefore,
  toCardsCents,
  type CardShare,
} from './cardSharesText'
import { moneyToPlan, shortWords, type TrackedSplit } from './splitText'

/** A bar from one percent to another; the words beside it say the same, so it is hidden from screen readers. */
function Bar({ start = 0, width, tone }: { start?: number; width: number; tone: string }) {
  const style = { '--start': `${start}%`, '--w': `${width}%` } as CSSProperties
  return (
    <span className="payoff-track" aria-hidden="true">
      <span className={`payoff-fast share-bar job-${tone}`} style={style} />
    </span>
  )
}

/** The money to plan, less each other job in turn, down to what the cards get; to the cent, so it adds up. */
function CountDown({ split }: { split: TrackedSplit }) {
  return (
    <ul className="payoff-rows share-steps small" aria-label="What comes before the cards">
      <li>
        <span className="row-between">
          <span>{split.carriedCents === 0 ? 'Paycheck' : 'Paycheck and checking'}</span>
          <Money cents={moneyToPlan(split)} precision="cents" />
        </span>
        <Bar width={100} tone="saving" />
      </li>
      {takenBefore(split).map((step) => (
        <li key={step.job}>
          <span className="row-between">
            <span>{step.label}</span>
            <Money cents={-step.cents} precision="cents" tone="neutral" />
          </span>
          <Bar start={step.startPercent} width={step.widthPercent} tone={step.job} />
        </li>
      ))}
      <li>
        <span className="row-between">
          <b>Left for cards</b>
          <b>
            <Money cents={toCardsCents(split)} precision="cents" />
          </b>
        </span>
        <Bar width={cardsPercent(split)} tone="debt" />
      </li>
    </ul>
  )
}

/** One card: its rate and amount, how much of what it owed that covers, and why. */
function ShareRow({ card }: { card: CardShare }) {
  const { settings, exact, money } = useApp()
  const date = (iso: string) => dayLabel(iso, settings.locale)
  const covers = coversWords(card, exact, date)
  const saves = savesWords(card, money)
  return (
    <li className="share-card stack-xs">
      <span className="row-between">
        <b>{card.name}</b>
        <b>
          <Money cents={card.amountCents} precision="cents" tone="neutral" />
        </b>
      </span>
      {card.amountCents > 0 && <Bar width={paidPercent(card)} tone="debt" />}
      <span>{card.reason}</span>
      {covers && <span className="small muted">{covers}</span>}
      <span className="small muted">
        {card.aprBps === null
          ? 'No interest rate yet'
          : `${percentText(card.aprBps / 100, settings.locale)} rate`}
        {saves && ` · ${saves}`}
      </span>
    </li>
  )
}

export function CardShares({ split, cards }: { split: TrackedSplit; cards: CardShare[] }) {
  const { money } = useApp()
  if (cards.length === 0) return null
  const title = cards.length === 1 ? 'Why this much to your card' : 'Why this much to each card'
  const order = orderWords(split, cards.length)
  const short = split.shortCents > 0
  return (
    <Card
      drill={cardSharesDrill(split, cards)}
      label={title}
      className="stack-sm"
      below={
        <>
          {/* Short, the musts take more than there is, so counting down would not add up. */}
          {short ? (
            <span className="small split-short">{shortWords(split.shortCents, money)}</span>
          ) : (
            <CountDown split={split} />
          )}
          {order && <span className="small muted">{order}</span>}
          <ol className="payoff-rows" aria-label="Each card, in order">
            {cards.map((card) => (
              <ShareRow key={card.accountId} card={card} />
            ))}
          </ol>
        </>
      }
    >
      <SectionHead icon="card" title={title} />
      <KeyFigure
        label={cards.length === 1 ? 'To your card this paycheck' : 'To cards this paycheck'}
        cents={toCardsCents(split)}
        precision="cents"
        tone="neutral"
      />
    </Card>
  )
}
