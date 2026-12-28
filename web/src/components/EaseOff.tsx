// The one place to spend less so the pace ends inside the plan, as a sentence
// (lib/easing.ts).

import type { Easing } from '../lib/easing'
import { Money } from './design/Money'

/** The one place that would bring the pace back inside, or how far it gets. */
export const EaseOff = ({ name, usualCents, days, lessCents, stillPastCents }: Easing) => (
  <>
    {name} usually takes about <Money cents={usualCents} /> over the {days}{' '}
    {days === 1 ? 'day' : 'days'} left, so{' '}
    {stillPastCents > 0 ? (
      <>
        going without it would still leave you <Money cents={stillPastCents} /> past.
      </>
    ) : (
      <>
        holding off on{' '}
        <strong>
          <Money cents={lessCents} /> of it
        </strong>{' '}
        keeps you inside.
      </>
    )}
  </>
)
