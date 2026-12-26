// Retirement's answer: about when work could become a choice, what that rests
// on, and what Leeway cannot see that would bring it closer. An age it cannot
// reach is never called a failure: it says what the savings could pay.

import type { ReactNode } from 'react'
import type { CaseAges, Uncounted } from '../../../../server/src/domain/retirement/stopping'
import { Money } from '../../components/design/Money'
import { About } from '../About'
import { paysAt, type Stopping } from './stop'

export function RetirementHeadline({
  stopping,
  fromSpending,
  uncounted,
  plannedAge,
}: {
  stopping: Stopping
  /** What is lived on is recent spending, not an income the owner chose. */
  fromSpending: boolean
  uncounted: Uncounted | null
  /** The age in the owner's plan, or their own once past it. */
  plannedAge: number
}) {
  const { ages, needMonthlyCents, years } = stopping
  const planned = years.find((year) => year.age === plannedAge)!
  if (ages.mid === null) {
    return (
      <Answer
        title={
          <>
            At {plannedAge}, you could have about{' '}
            <span className="hz-tone-save">
              <About cents={paysAt(planned)} /> a month
            </span>
          </>
        }
      >
        {needMonthlyCents === null ? (
          'Say what you want to live on under Your assumptions, and Leeway can say when work could be a choice. '
        ) : (
          <>
            You {fromSpending ? 'live on' : 'want'} <Money cents={needMonthlyCents} />.{' '}
            {ages.high !== null && (
              <>With strong markets, savings alone could cover it at {ages.high}. </>
            )}
          </>
        )}
        <NotCounted uncounted={uncounted} would="add to it" />
      </Answer>
    )
  }
  return (
    <Answer
      title={
        ages.mid === years[0]!.age ? (
          'Work could be a choice already'
        ) : (
          <>
            Work could be a choice at about <span className="hz-tone-save">{ages.mid}</span>
          </>
        )
      }
    >
      That is when your savings{planned.pays.pension.mid > 0 && ' and pension'} could pay the{' '}
      <strong>
        <Money cents={needMonthlyCents!} /> a month
      </strong>{' '}
      you {fromSpending ? 'live on now' : 'want'}. <Range ages={ages} />{' '}
      <NotCounted uncounted={uncounted} would="bring it closer" />
    </Answer>
  )
}

/** The answer in the page's largest words, with one plain sentence or two under it. */
export const Answer = ({ title, children }: { title: ReactNode; children: ReactNode }) => (
  <header className="hz-headline">
    <h1>{title}</h1>
    <p className="hz-why">{children}</p>
  </header>
)

/** How far strong and slow markets move it. */
function Range({ ages: { low, high, mid } }: { ages: CaseAges }) {
  if (low === mid && high === mid) return null
  return (
    <>
      Strong markets could make it {high}, and slow ones {low ?? 'later than 85'}.
    </>
  )
}

const UNCOUNTED: Record<Uncounted, string> = {
  payroll: 'Social Security and anything your job takes from your pay aren’t counted',
  pension_benefit: 'Social Security and your pension aren’t counted yet',
}

/** What is left out, and what counting it would do to the answer. */
const NotCounted = ({ uncounted, would }: { uncounted: Uncounted | null; would: string }) => (
  <>
    {uncounted ? UNCOUNTED[uncounted] : 'Social Security isn’t counted'}, and would {would}.
  </>
)
