// The picture under Ask Leeway's newest answer: the drawing from the screen
// the answer links to, so its words come with what they are about. Which one
// follows from that link alone, so it takes nothing more from the AI.

import type { ReactElement } from 'react'
import { paths } from '../../routes'
import '../bills/bills.css'
import '../debts/debts.css'
import '../horizon.css'
import '../plan/plan.css'
import '../retirement/retirement.css'
import '../spending/spending.css'
import '../wealth/wealth.css'
import './answer.css'
import {
  BillsPicture,
  DebtsPicture,
  PaycheckPicture,
  RetirementPicture,
  SpendingPicture,
  WorthPicture,
} from './pictures'

/** The drawing each screen lends, by its address. */
const PICTURES = new Map<string, ReactElement>([
  [paths.spending(), <SpendingPicture />],
  [paths.bills(), <BillsPicture />],
  [paths.plan(), <PaycheckPicture />],
  [paths.cardPayoff(), <DebtsPicture />],
  [paths.wealth(), <WorthPicture />],
  [paths.retirement(), <RetirementPicture />],
])

/** Whether a screen has a drawing to lend. */
export const hasPicture = (screen: string): boolean => PICTURES.has(screen)

export const AnswerPicture = ({ screen }: { screen: string }) => (
  <div className="hz hz-answer">{PICTURES.get(screen)}</div>
)
