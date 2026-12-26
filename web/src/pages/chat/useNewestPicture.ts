// Which screen's picture goes under the newest answer (horizon/answer): the
// first one it links to that has a picture. Only an answer given today gets
// one, since a picture shows today's figures and an older answer's words do
// not. The pictures are the new look's own, so no other look has them.

import type { Output } from '../../api/client'
import { hasPicture } from '../../horizon/answer/AnswerPicture'
import { useApp } from '../../lib/app'
import { todayIn } from '../../lib/dates'
import { useLook } from '../../lib/useLook'
import { answerPieces } from './AnswerText'

type Message = Output<'get_chat'>['messages'][number]

/** The first screen an answer links to whose picture can be drawn. */
function pictureIn(answer: string): string | null {
  const links = answerPieces(answer).flatMap((piece) => ('to' in piece ? piece.to : []))
  return links.find(hasPicture) ?? null
}

export function useNewestPicture(messages: readonly Message[]): string | null {
  const { timeZone } = useApp().settings
  const look = useLook()
  const newest = messages.at(-1)
  if (look !== 'horizon' || newest?.role !== 'assistant') return null
  const givenOn = todayIn(timeZone, new Date(newest.createdAt))
  return givenOn === todayIn(timeZone) ? pictureIn(newest.text) : null
}
