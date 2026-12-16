import { cn } from 'cn'
import { type CSSProperties, type PointerEvent, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { FadingText } from '@/components/FadingText'
import { addDays, lowest } from '@/lib/forecast'
import { formatDay, formatMoney, formatShortDay } from '@/lib/format'
import { roundUp } from '@/lib/savings'
import { useCounted } from '@/lib/useCounted'

type Props = {
  /** What the chart is about, for screen readers. */
  label: string
  /** The first day: "2026-11-18". */
  today: string
  /** What is there at the end of each day, from today. There may be more of them than are shown. */
  balances: number[]
  /** How many days are shown. With another number the line draws itself together, or apart. */
  days: number
  /** Days on which the salary comes. */
  paydays: string[]
  color: string
}

/**
 * How much money will be there, day by day, on one scale. The amount above it is the least there will be, or that
 * of the day under the mouse. The list beside it says the same in numbers, so it needs no table of its own.
 */
export function ForecastChart({ label, today, balances, days, paydays, color }: Props) {
  const { t, i18n } = useTranslation()
  const [pointed, setPointed] = useState<number>()
  const gradient = useId()
  const shown = balances.slice(0, days + 1)
  const low = lowest(shown)
  const at = Math.min(pointed ?? low.day, days)
  const amount = useCounted(shown[at])

  // The line of nothing is always there: how far people are from it is what they look for.
  const top = roundUp(Math.max(...shown)) || 1
  const bottom = -roundUp(-Math.min(0, low.amount))
  const y = (cents: number) => ((top - cents) / (top - bottom)) * 100
  const zero = y(0)
  const steps = balances.flatMap((cents, i) => (i ? [`${i},${y(balances[i - 1])}`, `${i},${y(cents)}`] : [`0,${y(cents)}`]))
  const line = `M${steps.join('L')}`
  const path = (d: string) => ({ d, style: { d: `path("${d}")` } as CSSProperties })
  const left = (day: number) => `${(day / days) * 100}%`
  const moving = 'transition-[left,top] duration-700 ease-out motion-reduce:transition-none'

  const dayOf = (i: number) => formatDay(addDays(today, i), i18n.language)
  const money = (cents: number) => formatMoney(cents, i18n.language)

  function point(e: PointerEvent<HTMLElement>) {
    if (e.pointerType !== 'mouse') return
    const box = e.currentTarget.getBoundingClientRect()
    setPointed(Math.round(Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * days))
  }

  return (
    <section aria-label={label} className="flex w-full min-w-0 flex-col gap-3">
      <div>
        <div className="h-6">
          <FadingText
            text={pointed === undefined ? t('forecast.least', { date: formatShortDay(addDays(today, at), i18n.language) }) : dayOf(at)}
            className="text-muted-foreground"
          />
        </div>
        <p className={cn('text-2xl tabular-nums', shown[at] < 0 && 'text-negative')}>{money(amount)}</p>
      </div>
      <div>
        <div className="relative mt-5 h-52" onPointerMove={point} onPointerLeave={() => setPointed(undefined)}>
          {/* Paydays further away wait beside it, unseen, and come in together with the line. */}
          <div aria-hidden className="pointer-events-none absolute inset-0 overflow-x-clip text-xs text-muted-foreground">
            <span className="absolute -top-4.5 left-0 tabular-nums">{money(top)}</span>
            <div className="absolute inset-x-0 top-0 border-t border-foreground/10" />
            <div className={cn('absolute inset-x-0 border-t border-foreground/40', moving)} style={{ top: `${zero}%` }} />
            {bottom < 0 && <div className="absolute inset-x-0 bottom-0 border-t border-foreground/10" />}
            {paydays.map((day) => {
              const i = Math.round((Date.parse(day) - Date.parse(today)) / 864e5)
              return (
                <div
                  key={day}
                  className={cn('absolute inset-y-0 border-l border-dashed border-foreground/40', moving, i > days && 'opacity-0')}
                  style={{ left: left(i) }}
                >
                  {i / days > 0.25 && i / days < 0.9 && (
                    <span className="absolute -top-4.5 -translate-x-1/2 whitespace-nowrap">{t('recurring.payday')}</span>
                  )}
                </div>
              )
            })}
          </div>
          <div aria-hidden className="absolute inset-0 overflow-hidden">
            <svg
              viewBox={`0 0 ${balances.length - 1} 100`}
              preserveAspectRatio="none"
              className="h-full overflow-visible transition-[width] duration-700 ease-out motion-reduce:transition-none"
              style={{ width: `${((balances.length - 1) / days) * 100}%` }}
            >
              <defs>
                {/* Below the line of nothing everything is red. */}
                {(['area', 'line'] as const).map((part) => (
                  <linearGradient key={part} id={`${gradient}-${part}`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="100">
                    <stop offset={`${zero}%`} stopColor={part === 'area' ? color : 'var(--foreground)'} />
                    <stop offset={`${zero}%`} stopColor="var(--negative)" />
                  </linearGradient>
                ))}
              </defs>
              <path
                {...path(`${line}L${balances.length - 1},${zero}L0,${zero}Z`)}
                fill={`url(#${gradient}-area)`}
                className="opacity-35 transition-[d] duration-700 ease-out motion-reduce:transition-none"
              />
              <path
                {...path(line)}
                fill="none"
                stroke={`url(#${gradient}-line)`}
                strokeLinejoin="round"
                className="[stroke-width:2] transition-[d] duration-700 ease-out [vector-effect:non-scaling-stroke] motion-reduce:transition-none"
              />
            </svg>
          </div>
          <div
            aria-hidden
            className={cn('pointer-events-none absolute inset-y-0 w-px bg-foreground/60', pointed === undefined && moving)}
            style={{ left: left(at) }}
          >
            <span
              className={cn(
                'absolute left-1/2 size-3 -translate-1/2 rounded-full border-2 border-background bg-foreground',
                shown[at] < 0 && 'bg-negative',
                pointed === undefined && moving,
              )}
              style={{ top: `${y(shown[at])}%` }}
            />
          </div>
          {/* Takes fingers and arrow keys, and says the day and the amount. */}
          <input
            type="range"
            aria-label={label}
            aria-valuetext={`${dayOf(at)}: ${money(shown[at])}`}
            min={0}
            max={days}
            value={at}
            onChange={(e) => setPointed(Number(e.target.value))}
            onBlur={() => setPointed(undefined)}
            className="peer absolute inset-0 size-full cursor-crosshair touch-pan-y opacity-0"
          />
          <div aria-hidden className="pointer-events-none absolute -inset-1 rounded-lg peer-focus-visible:ring-3 peer-focus-visible:ring-ring" />
        </div>
        <div aria-hidden className="mt-1.5 flex justify-between text-xs text-muted-foreground tabular-nums">
          {[0, 1, 2, 3].map((i) => (
            <span key={i}>{formatShortDay(addDays(today, (days / 3) * i), i18n.language)}</span>
          ))}
        </div>
      </div>
    </section>
  )
}
