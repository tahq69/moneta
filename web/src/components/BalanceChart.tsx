import { cn } from 'cn'
import { type CSSProperties, type PointerEvent, type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { FadingText } from '@/components/FadingText'
import { Button } from '@/components/ui/button'
import { formatMoney, formatMonth } from '@/lib/format'
import { roundUp } from '@/lib/savings'

/** One debt: what is left of it at the end of each month. */
export type ChartArea = {
  id: number
  name: string
  color: string
  values: number[]
  /** Stands under its name while no month is pointed at, such as the month it is gone. */
  note?: string
}

type Props = {
  /** What the chart is about, for screen readers. */
  label: string
  /** "2026-11", one after another. */
  months: string[]
  /** The place of the month that is now. Before it is what really happened. */
  now: number
  /** The place of the month that the amounts are about while people point at none. */
  start: number
  /** The largest first: it lies at the bottom. */
  areas: ChartArea[]
  /** What all areas together are. */
  name: string
  /** What it is compared with: a dashed line. */
  other?: { name: string; values: number[] }
  /** The same in words, as a table. */
  children: ReactNode
}

/**
 * How debts go down, month by month, on one scale. The amounts above are about the month under the mouse, or
 * the one chosen with the arrow keys or a finger.
 */
export function BalanceChart({ label, months, now, start, areas, name, other, children }: Props) {
  const { t, i18n } = useTranslation()
  const [table, setTable] = useState(false)
  const [pointed, setPointed] = useState<number>()
  const money = (cents: number) => formatMoney(cents, i18n.language)
  const last = months.length - 1
  const at = Math.min(pointed ?? start, last)
  const valueOf = (values: number[], i: number) => values[i] ?? 0
  const sumAt = (i: number, count = areas.length) => areas.slice(0, count).reduce((sum, area) => sum + valueOf(area.values, i), 0)

  const top = roundUp(Math.max(...months.map((_, i) => Math.max(sumAt(i), other ? valueOf(other.values, i) : 0)))) || 1
  const x = (i: number) => (last ? (i / last) * 100 : 0)
  const y = (cents: number) => 100 - (cents / top) * 100
  const line = (heights: number[]) => heights.map((cents, i) => `${x(i)},${y(cents)}`)
  // Every path has a point for each month, so a path can run from one shape to the next.
  const shape = (index: number) => {
    const upper = line(months.map((_, i) => sumAt(i, index + 1)))
    const lower = line(months.map((_, i) => sumAt(i, index)))
    return `M${upper.join('L')}L${lower.toReversed().join('L')}Z`
  }
  const path = (d: string) => ({ d, style: { d: `path("${d}")` } as CSSProperties })

  const januaries = months.flatMap((month, i) => (month.endsWith('-01') ? [i] : []))
  const every = Math.ceil(januaries.length / 5)
  const years = januaries.filter((_, i) => i % every === 0)

  function point(e: PointerEvent<HTMLElement>) {
    if (e.pointerType !== 'mouse') return
    const box = e.currentTarget.getBoundingClientRect()
    setPointed(Math.round(Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * last))
  }

  return (
    <section aria-label={label} className="flex w-full min-w-0 flex-col gap-4">
      <div className="h-6">
        <FadingText text={formatMonth(months[at], i18n.language)} className="font-medium" />
      </div>
      <dl className="grid grid-cols-2 gap-4">
        <div>
          <dt className="flex items-center gap-2 text-sm text-muted-foreground">
            {areas.length === 1 && <Dot color={areas[0].color} />}
            {name}
          </dt>
          <dd className="text-xl tabular-nums">{money(sumAt(at))}</dd>
        </div>
        {other && (
          <div>
            <dt className="flex items-center gap-2 text-sm text-muted-foreground">
              <span aria-hidden className="w-4 border-t-2 border-dashed border-muted-foreground" />
              {other.name}
            </dt>
            <dd className="text-xl tabular-nums">{money(valueOf(other.values, at))}</dd>
          </div>
        )}
      </dl>
      {table ? (
        children
      ) : (
        <div>
          <div className="relative mt-5 h-48" onPointerMove={point} onPointerLeave={() => setPointed(undefined)}>
            <div aria-hidden className="pointer-events-none absolute inset-0 text-xs text-muted-foreground">
              {/* Debts go down, so there is room for the scale on the right. */}
              <span className="absolute -top-4.5 right-0 tabular-nums">{money(top)}</span>
              <div className="absolute inset-x-0 top-0 border-t border-foreground/10" />
              <div className="absolute inset-x-0 top-1/2 border-t border-foreground/10" />
              <div className="absolute inset-x-0 bottom-0 border-t border-foreground/30" />
              {now > 0 && (
                <div className="absolute inset-y-0 border-l border-foreground/30" style={{ left: `${x(now)}%` }}>
                  <span className="absolute -top-4.5 -translate-x-1/2">{t('debts.today')}</span>
                </div>
              )}
            </div>
            <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full">
              {areas.map((area, i) => (
                <path
                  key={area.id}
                  {...path(shape(i))}
                  fill={area.color}
                  className="stroke-background [stroke-width:1.5] transition-[d] duration-700 ease-out [vector-effect:non-scaling-stroke] motion-reduce:transition-none"
                />
              ))}
              {other && (
                <path
                  {...path(`M${line(months.map((_, i) => valueOf(other.values, i))).join('L')}`)}
                  className="fill-none stroke-foreground [stroke-dasharray:5_4] [stroke-width:1.75] transition-[d] duration-700 ease-out [vector-effect:non-scaling-stroke] motion-reduce:transition-none"
                />
              )}
            </svg>
            <div aria-hidden className="pointer-events-none absolute inset-y-0 w-px bg-foreground" style={{ left: `${x(at)}%` }}>
              <span
                className="absolute left-1/2 size-3 -translate-1/2 rounded-full border-2 border-background bg-foreground"
                style={{ top: `${y(sumAt(at))}%` }}
              />
            </div>
            {/* Takes fingers and arrow keys, and says the month and the amount. */}
            <input
              type="range"
              aria-label={label}
              aria-valuetext={[
                formatMonth(months[at], i18n.language),
                `${name}: ${money(sumAt(at))}`,
                other && `${other.name}: ${money(valueOf(other.values, at))}`,
              ]
                .filter(Boolean)
                .join(', ')}
              min={0}
              max={last}
              value={at}
              onChange={(e) => setPointed(Number(e.target.value))}
              onBlur={() => setPointed(undefined)}
              className="peer absolute inset-0 size-full cursor-crosshair touch-pan-y opacity-0"
            />
            <div aria-hidden className="pointer-events-none absolute -inset-1 rounded-lg peer-focus-visible:ring-3 peer-focus-visible:ring-ring" />
          </div>
          <div aria-hidden className="relative mt-1 h-5 text-xs text-muted-foreground tabular-nums">
            {years.map((i) => (
              <span key={i} className={cn('absolute', x(i) > 92 ? '-translate-x-full' : x(i) > 4 && '-translate-x-1/2')} style={{ left: `${x(i)}%` }}>
                {months[i].slice(0, 4)}
              </span>
            ))}
          </div>
          {areas.length > 1 && (
            <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3">
              {areas.map((area) => (
                <li key={area.id} className="flex min-w-0 gap-2">
                  <Dot color={area.color} className="mt-1.25" />
                  <span className="min-w-0 text-sm">
                    <span className="block wrap-break-word">{area.name}</span>
                    <span className="block text-muted-foreground tabular-nums">
                      {pointed === undefined ? area.note : money(valueOf(area.values, at))}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <Button type="button" variant="ghost" className="-ml-4 self-start" onClick={() => setTable(!table)}>
        {t(table ? 'savings.asChart' : 'savings.asTable')}
      </Button>
    </section>
  )
}

function Dot({ color, className }: { color: string; className?: string }) {
  return <span aria-hidden className={cn('size-2.5 shrink-0 rounded-full', className)} style={{ background: color }} />
}
