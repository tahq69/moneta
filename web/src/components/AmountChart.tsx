import { cn } from 'cn'
import { type PointerEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { FadingText } from '@/components/FadingText'
import { formatDate, formatMoney } from '@/lib/format'
import type { Dated } from '@/lib/recurring'

const ROOM = 24 // payments

type Props = {
  /** The oldest first. Amounts have no sign. */
  payments: Dated[]
  /** A dashed line: what is expected each time. */
  expected?: number
  color: string
}

/**
 * How much it was each time. The amount and the day above it are those of the last payment, or of the one under
 * the mouse. The list of payments beside it says the same in numbers, so it needs no table of its own.
 */
export function AmountChart({ payments, expected, color }: Props) {
  const { t, i18n } = useTranslation()
  const [pointed, setPointed] = useState<number>()
  const shown = payments.slice(-ROOM)
  if (shown.length < 2) return null
  const last = shown.length - 1
  const at = pointed === undefined ? last : Math.min(pointed, last)
  const top = Math.max(...shown.map((p) => p.amount), expected ?? 0) || 1
  const money = (cents: number) => formatMoney(cents, i18n.language)
  const day = (date: string) => formatDate(date, i18n.language)

  function point(e: PointerEvent<HTMLElement>) {
    if (e.pointerType !== 'mouse') return
    const box = e.currentTarget.getBoundingClientRect()
    setPointed(Math.min(last, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * shown.length))))
  }

  return (
    <section aria-label={t('recurring.chart')} className="flex w-full min-w-0 flex-col gap-3">
      <div>
        <div className="h-5 text-sm">
          <FadingText text={day(shown[at].date)} className="text-muted-foreground" />
        </div>
        <p className="text-xl tabular-nums">{money(shown[at].amount)}</p>
      </div>
      <div>
        <div className="relative h-36" onPointerMove={point} onPointerLeave={() => setPointed(undefined)}>
          <div aria-hidden className="absolute inset-0 flex items-end border-b border-foreground/30">
            {shown.map(({ date, amount }, i) => (
              <span key={`${date}-${i}`} className="flex h-full flex-1 items-end justify-center">
                <span
                  className={cn(
                    'w-3/5 max-w-6 rounded-t transition-[height,opacity] duration-300 ease-out motion-reduce:transition-none',
                    pointed !== undefined && i !== at && 'opacity-40',
                  )}
                  style={{ height: `${(amount / top) * 100}%`, background: color }}
                />
              </span>
            ))}
          </div>
          {expected !== undefined && (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-foreground"
              style={{ bottom: `${(expected / top) * 100}%` }}
            />
          )}
          {/* Takes fingers and arrow keys, and says the day and the amount. */}
          <input
            type="range"
            aria-label={t('recurring.chart')}
            aria-valuetext={`${day(shown[at].date)}: ${money(shown[at].amount)}`}
            min={0}
            max={last}
            value={at}
            onChange={(e) => setPointed(Number(e.target.value))}
            onBlur={() => setPointed(undefined)}
            className="peer absolute inset-0 size-full cursor-crosshair touch-pan-y opacity-0"
          />
          <div aria-hidden className="pointer-events-none absolute -inset-1 rounded-lg peer-focus-visible:ring-3 peer-focus-visible:ring-ring" />
        </div>
        <div aria-hidden className="mt-1 flex justify-between text-xs text-muted-foreground tabular-nums">
          <span>{day(shown[0].date)}</span>
          <span>{day(shown[last].date)}</span>
        </div>
      </div>
      {expected !== undefined && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <span aria-hidden className="w-4 border-t-2 border-dashed border-foreground" />
          {t('recurring.expected', { amount: money(expected) })}
        </p>
      )}
    </section>
  )
}
