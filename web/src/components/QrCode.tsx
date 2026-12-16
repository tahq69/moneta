import { encode } from 'uqr'

type Props = {
  /** What the camera gets, such as an address. */
  value: string
  /** What it is, for people who cannot see it. */
  label: string
}

/** A code for the camera of a phone, dark on light in both themes: many cameras read nothing else. */
export function QrCode({ value, label }: Props) {
  const { data, size } = encode(value, { ecc: 'M', border: 0 })
  const squares = data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ''))).join('')
  return (
    <div className="w-full max-w-56 rounded-3xl bg-code-surface p-6">
      <svg role="img" aria-label={label} viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" className="block w-full fill-code">
        <path d={squares} />
      </svg>
    </div>
  )
}
