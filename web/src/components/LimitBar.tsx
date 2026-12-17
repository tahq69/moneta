import { fill } from '@/lib/tax'

type Props = { parts: { color: string; amount: number }[]; limit: number }

/** How much of a limit is used, and by what. The words beside it say the same in numbers. */
export function LimitBar({ parts, limit }: Props) {
  return (
    <span aria-hidden className="flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-foreground/10">
      {fill(parts, limit).map(({ color, amount }) => (
        <span
          key={color}
          className="block h-full transition-[width] duration-500 motion-reduce:transition-none"
          style={{ width: `${(amount / limit) * 100}%`, background: color }}
        />
      ))}
    </span>
  )
}
