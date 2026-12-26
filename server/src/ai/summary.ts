// Writes the dashboard summary with an AI model, through the usage layer,
// which picks the model and keeps the call within the monthly limit. Only
// used when the owner turns it on and sets ANTHROPIC_API_KEY themselves.

import { z } from 'zod'
import type { AiGateway } from '../domain/ai/gateway.js'
import type { SummaryFacts } from '../domain/summaryFacts.js'
import { MAX_POINTS, type SummaryText } from '../domain/summaryText.js'
import type { SummaryWriter } from './writer.js'

/** The shape the model is asked for. Lengths are checked after, in `checked`. */
const outputShape = z.object({
  headline: z.string(),
  points: z.array(z.string()),
})

/** What the dashboard accepts: one short headline and one to four short points. */
const checked = z.object({
  headline: z.string().trim().min(1).max(160),
  points: z.array(z.string().trim().min(1).max(240)).min(1).max(MAX_POINTS),
})

export const SYSTEM_PROMPT = `You write the short summary at the top of a personal budgeting dashboard, for the person whose money it is. They glance at it to learn how their money is doing and whether anything needs them.

Write a headline: one sentence, at most 15 words, on how this budget period is going.
Then write 2 to 4 points, most useful first, each one sentence of at most 20 words.

Use only the facts you are given, and copy amounts and dates exactly as written. Do not guess at causes the facts do not show. Speak to the person as "you", warmly and plainly, like a sharp friend who is good with money. Lead with anything that needs them today. When fixedHeadline is set, use it as the headline word for word, and do not repeat it in the points. When things are fine, say so briefly. For what the person can spend, quote spendNow.amount and spendNow.perDay: they are the one figure their dashboard leads with, the lesser of what is left of the spending limit and what checking can safely cover before payday. spendingLimit is the one limit on everyday spending: when pastBy is set, say they are that much past it, and never work out another amount over from the period figures. cashInChecking is detail behind it, never a figure to spend, and neither is any period figure. When spendNow.note is set, say it plainly. When spendNow.checkingBalanceKnown is false, do not talk about cash or payday. A pay figure marked estimated is a cautious estimate until more paychecks confirm how often pay comes, so say so. The heads-up messages are written for an assistant, so put them in your own words for the person, and never mention tools. Payroll deductions such as a pension or a 401(k) never show in the bank: a pension counts only once the person enters it, and a 401(k) only once they save a recent paystub that shows it, so the facts may leave out saving that happens, and a pension is retirement saving in itself. Never say or imply that the person saves too little or should save more, or that they are behind on saving for retirement. Do not use dashes as punctuation.`

/** Thinking always runs on these models; low effort keeps a short summary quick and cheap. */
const EFFORT = 'low'
/** Room for the model's thinking as well as the few sentences it returns. */
export const SUMMARY_MAX_TOKENS = 4000

export class AiSummaryWriter implements SummaryWriter {
  constructor(private readonly ai: AiGateway) {}

  get name(): string {
    return this.ai.name
  }

  /** Writes the summary, or throws; an AiLimitError says the monthly limit stopped it. */
  async write(facts: SummaryFacts): Promise<SummaryText> {
    const reply = await this.ai.run('summary', {
      system: SYSTEM_PROMPT,
      content: [
        { type: 'text', text: `Today's facts, as JSON:\n${JSON.stringify(facts, null, 2)}` },
      ],
      format: outputShape,
      effort: EFFORT,
      maxTokens: SUMMARY_MAX_TOKENS,
    })
    if (reply.stop === 'refused') throw new Error('The model declined to write a summary')
    if (reply.stop === 'cut_off') throw new Error('The summary was cut off')
    const result = checked.safeParse(reply.output)
    if (!result.success) throw new Error('The summary came back in an unexpected shape')
    // An urgent account alert always leads, whatever the model wrote.
    return { ...result.data, headline: facts.fixedHeadline ?? result.data.headline }
  }
}
