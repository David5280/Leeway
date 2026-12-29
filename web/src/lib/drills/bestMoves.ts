// The drill-down for the best moves outside the paycheck: the math behind the
// first, then the others, each with why and a way to its page. Pure.

import { forMove, moveWords, rangeOf, worthSentence, type BestMove, type Say } from '../bestMoves'
import type { DrillDown, DrillItem, DrillMath } from '../drill'
import { lossTaxWords } from '../saleTax'

/** The card's and the drill's one name, so the two always agree. */
export const BEST_MOVES_TITLE = 'Money you could keep'

const minus = 'minus' as const

function mathOf(move: BestMove, say: Say): DrillMath {
  return forMove<DrillMath>(
    {
      sell_to_pay: ({ savesCents, grows, asUsual, lossCountsBy }, { money, date }) => ({
        terms: [
          { label: 'Interest saved on your budgets', value: { cents: savesCents } },
          { label: 'what it might earn in good years', value: { cents: grows.high }, op: minus },
        ],
        result: { label: 'Ahead even then', value: { cents: savesCents - grows.high } },
        note: [
          'It saves less the sooner your debt is gone.',
          asUsual &&
            `If spending stays as it is, it saves ${money(asUsual.savesCents)}, beside ${rangeOf(asUsual.grows, money)} left invested that long.`,
          lossTaxWords({ lossCountsBy }, date) || 'Tax on a sale is not counted.',
          'Keeping some because you enjoy it is fine too.',
        ]
          .filter(Boolean)
          .join(' '),
      }),
      use_free_card: ({ worthCents }) => ({
        terms: [
          {
            label: 'Interest on a usual month of purchases',
            value: { cents: worthCents / 12, precision: 'cents' },
          },
          { label: 'months', value: { text: '12' }, op: 'times' },
        ],
        result: { label: 'In a year', value: { cents: worthCents } },
        note: 'That is with each month paid off by its end, and more when it stays longer. Another card is free only while you pay its statements in full. Points are not counted.',
      }),
      stop_fee: ({ worthCents, count }) => ({
        terms: [
          { label: 'Charged on average', value: { cents: worthCents / count, precision: 'cents' } },
          { label: 'times in the last year', value: { text: `${count}` }, op: 'times' },
        ],
        result: { label: 'In the last year', value: { cents: worthCents } },
      }),
      ask_for_quote: ({ worthCents, monthlyCents, beforeMonthlyCents }) => ({
        terms: [
          { label: 'A year of it now', value: { cents: monthlyCents * 12 } },
          {
            label: 'at the price a year ago',
            value: { cents: beforeMonthlyCents * 12 },
            op: minus,
          },
        ],
        result: { label: 'More a year', value: { cents: worthCents } },
        note: 'Compare the same cover or speed, then ask yours to match it.',
      }),
      drop_card_fee: ({ feeCents, creditsCents, worthCents }) => ({
        terms: [
          { label: 'The last yearly fee', value: { cents: feeCents } },
          { label: 'credits it gave back since', value: { cents: creditsCents }, op: minus },
        ],
        result: { label: 'What holding it cost', value: { cents: worthCents } },
        note: 'Your bank sends no points or lounge visits, so weigh those too. Changing cards at the same bank most often keeps the account open.',
      }),
      lower_rate: ({ stay, move: moved, savesCents }) => ({
        terms: [
          { label: 'Interest as things are', value: { cents: stay.costCents } },
          {
            label: 'the fee and interest once moved',
            value: { cents: moved.costCents },
            op: minus,
          },
        ],
        result: { label: 'Saved', value: { cents: savesCents } },
        note: 'It works only if you qualify and nothing new goes on the old cards. A bank seldom takes a balance from its own cards.',
      }),
      file_early: (
        { lateInterestCents, soonInterestCents, savesCents, usualOn, soonOn },
        { date },
      ) => ({
        terms: [
          {
            label: `Interest if it comes ${date(usualOn)} again`,
            value: { cents: lateInterestCents },
          },
          {
            label: `if it comes around ${date(soonOn)}`,
            value: { cents: soonInterestCents },
            op: minus,
          },
        ],
        result: { label: 'Saved', value: { cents: savesCents } },
        note: 'No refund is certain, so no plan here counts on one. If you turn out to owe, you can still file early and pay by the April deadline.',
      }),
    },
    move,
    say,
  )
}

const rowOf =
  (say: Say) =>
  (move: BestMove, index: number): DrillItem => {
    const words = moveWords(move, say)
    return {
      ...{
        key: `${move.kind} ${index}`,
        label: words.name,
        detail: `${worthSentence(words)} ${words.about}`,
      },
      ...{ value: { cents: move.worthCents }, to: words.to },
    }
  }

export function bestMovesDrill([first, ...rest]: [BestMove, ...BestMove[]], say: Say): DrillDown {
  const { name, to } = moveWords(first, say)
  return {
    title: BEST_MOVES_TITLE,
    subtitle: name,
    figure: { cents: first.worthCents },
    math: mathOf(first, say),
    items: { title: 'Also worth doing', rows: rest.map(rowOf(say)) },
    more: { to, label: 'See more on this' },
  }
}
