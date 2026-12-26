// The way back from a page a tap deeper, on a line of its own over the answer.

import { Link } from 'react-router-dom'
import { Icon } from '../components/ui'

export const Back = ({ to, label }: { to: string; label: string }) => (
  <p className="hz-back">
    <Link to={to} className="hz-link">
      <Icon name="back" size={16} /> {label}
    </Link>
  </p>
)
