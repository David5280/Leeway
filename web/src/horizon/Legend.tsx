// What the colors beside it stand for, each by the job its money has
// (sheets/picture.css), for a drawing whose parts carry no names of their own.

export type LegendEntry = readonly [tone: string, name: string]

export const Legend = ({ entries }: { entries: readonly LegendEntry[] }) => (
  <ul className="hz-legend">
    {entries.map(([tone, name]) => (
      <li key={tone} className={`hz-${tone}`}>
        {name}
      </li>
    ))}
  </ul>
)
