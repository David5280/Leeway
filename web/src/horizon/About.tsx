// An amount years away, rounded to what a projection can know (roughly.ts).

import { Money } from '../components/design/Money'
import { roughly } from './roughly'

export const About = ({ cents, as }: { cents: number; as?: 'tspan' }) => (
  <Money cents={roughly(cents)} as={as} />
)
