// An amount years away, to about two figures: one to the dollar would claim
// to know more than anyone can.

import { Money } from '../../components/design/Money'
import { roughly } from './future'

export const About = ({ cents, as }: { cents: number; as?: 'tspan' }) => (
  <Money cents={roughly(cents)} as={as} />
)
