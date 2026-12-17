import { cn } from 'cn'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { FadingText } from '@/components/FadingText'
import { Button } from '@/components/ui/button'
import { formatMoney, formatMonth, localeFor } from '@/lib/format'
import { roundUp } from '@/lib/savings'
import { useCounted } from '@/lib/useCounted'

const ROOM = 12 // bars that a thumb can still hit on a phone

type Props = {
  label: string
  /** Every month from the first to the last: "2026-07". A negative amount is money that came back. */
  months: { month: string; amount: number }[]
  color: string
  /** "2026-07" */
  chosen?: string
  /** Pressing the chosen one again gives undefined. */
  onChoose: (month?: string) => void
}

/**
 * One amount for each month. The number above is about the month under the mouse or the chosen one, and otherwise
 * about all of them. Only the last 12 are drawn; the table has every one.
 */
export function MonthBars({ label, months, color, chosen, onChoose }: Props) {
  const { t, i18n } = useTranslation()
  const [table, setTable] = useState(false)
  const [pointed, setPointed] = useState<string>()
  const about = months.find(({ month }) => month === (pointed ?? chosen))
  const total = months.reduce((sum, { amount }) => sum + amount, 0)
  const shown = useCounted(about ? about.amount : total)
  const money = (cents: number) => formatMoney(cents, i18n.language)
  const name = (month: string) => formatMonth(month, i18n.language)

  return (
    <section aria-label={label} className="flex w-full min-w-0 flex-col gap-4">
      <div>
        <div className="h-6">
          <FadingText text={about ? name(about.month) : label} className="font-medium" />
        </div>
        <p className="text-xl tabular-nums">{money(shown)}</p>
      </div>
      {table ? (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th className="py-2 pr-2 font-normal">{t('savings.month')}</th>
              <th className="py-2 pl-2 text-right font-normal">{t('reports.cost')}</th>
            </tr>
          </thead>
          <tbody>
            {months.map(({ month, amount }) => (
              <tr key={month}>
                <th className="py-1.5 pr-2 text-left font-normal">{name(month)}</th>
                <td className="py-1.5 pl-2 text-right tabular-nums">{amount ? money(amount) : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <Bars label={label} months={months.slice(-ROOM)} color={color} about={about?.month} chosen={chosen} onChoose={onChoose} onPoint={setPointed} />
      )}
      <div className="flex flex-wrap items-center gap-x-4">
        <Button type="button" variant="ghost" className="-ml-4" onClick={() => setTable(!table)}>
          {t(table ? 'savings.asChart' : 'savings.asTable')}
        </Button>
        {!table && months.length > ROOM && (
          <p className="text-sm text-muted-foreground">{t('reports.lastMonths', { count: ROOM })}</p>
        )}
      </div>
    </section>
  )
}

type BarsProps = Props & {
  /** The month the number is about: the others step back. */
  about?: string
  onPoint: (month?: string) => void
}

function Bars({ label, months, color, about, chosen, onChoose, onPoint }: BarsProps) {
  const { i18n } = useTranslation()
  const letter = new Intl.DateTimeFormat(localeFor(i18n.language), { month: 'narrow', timeZone: 'UTC' })
  const money = (cents: number) => formatMoney(cents, i18n.language)
  const top = roundUp(Math.max(0, ...months.map((m) => m.amount)))
  const bottom = roundUp(Math.max(0, ...months.map((m) => -m.amount)))
  // Without any money there is still a line to stand on.
  const whole = top + bottom || 1
  const percent = (cents: number) => `${(cents / whole) * 100}%`
  // A few months stay together at the left instead of drifting apart.
  const columns = { gridTemplateColumns: `repeat(${months.length}, minmax(0, 3.5rem))` }

  return (
    <div className="relative pt-5" onPointerLeave={() => onPoint(undefined)}>
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-5 h-40 text-xs text-muted-foreground">
        {top > 0 && (
          <div className="absolute inset-x-0 top-0 border-t border-foreground/10">
            <span className="absolute -top-4.5 left-0 tabular-nums">{money(top)}</span>
          </div>
        )}
        <div className="absolute inset-x-0 border-t border-foreground/30" style={{ top: percent(top) }} />
      </div>
      <div
        role="group"
        aria-label={label}
        className="relative grid"
        style={columns}
      >
        {months.map(({ month, amount }) => (
          <button
            key={month}
            type="button"
            aria-pressed={chosen === month}
            aria-label={`${formatMonth(month, i18n.language)}: ${money(amount)}`}
            onClick={() => onChoose(chosen === month ? undefined : month)}
            onPointerEnter={(e) => e.pointerType === 'mouse' && onPoint(month)}
            onFocus={(e) => e.currentTarget.matches(':focus-visible') && onPoint(month)}
            onBlur={() => onPoint(undefined)}
            className="group relative flex flex-col items-center rounded-lg outline-none transition-colors hover:bg-foreground/5 focus-visible:ring-3 focus-visible:ring-ring"
          >
            <span
              aria-hidden
              className={cn(
                'relative h-40 w-full transition-opacity duration-300 motion-reduce:transition-none',
                about !== undefined && about !== month && 'opacity-40',
              )}
            >
              <span
                className={cn(
                  'absolute left-1/2 w-3/5 max-w-5 -translate-x-1/2 transition-[height,top,bottom,background-color] duration-700 ease-out motion-reduce:transition-none',
                  amount < 0 ? 'rounded-b' : 'rounded-t',
                )}
                style={{
                  background: color,
                  height: percent(Math.abs(amount)),
                  ...(amount < 0 ? { top: percent(top) } : { bottom: percent(bottom) }),
                }}
              />
            </span>
            <span
              aria-hidden
              className="mt-1 grid size-7 place-items-center rounded-full text-sm text-muted-foreground group-aria-pressed:bg-primary group-aria-pressed:text-primary-foreground"
            >
              {letter.format(new Date(`${month}-01T00:00:00Z`))}
            </span>
          </button>
        ))}
      </div>
      {/* Where a year starts, and at the first one, if there is room before the next: letters alone do not say it. */}
      <div aria-hidden className="grid text-center text-xs text-muted-foreground tabular-nums" style={columns}>
        {months.map(({ month }, i) => (
          <span key={month} className="flex h-4 justify-center whitespace-nowrap">
            {(month.endsWith('-01') || (i === 0 && !months[1]?.month.endsWith('-01'))) && month.slice(0, 4)}
          </span>
        ))}
      </div>
    </div>
  )
}
