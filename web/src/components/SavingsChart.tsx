import { cn } from 'cn'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { FadingText } from '@/components/FadingText'
import { Button } from '@/components/ui/button'
import { formatMoney, formatMonth, localeFor } from '@/lib/format'
import { roundUp, type Sums } from '@/lib/savings'
import { useCounted } from '@/lib/useCounted'

type Props = {
  year: number
  /** January first. */
  months: Sums[]
  /** 1 to 12. */
  chosen?: number
  /** Pressing the chosen one again gives undefined. */
  onChoose: (month?: number) => void
}

/** Up is paid in, down is taken out, on one scale. Both words and both colours say which is which. */
const SIDES = [
  { side: 'in', color: 'var(--series-1)' },
  { side: 'out', color: 'var(--series-2)' },
] as const

/**
 * What was paid in to savings and taken out of them, month by month. The numbers above are about the whole
 * year, or about the month under the mouse or the chosen one. The same can be read as a table.
 */
export function SavingsChart({ year, months, chosen, onChoose }: Props) {
  const { t, i18n } = useTranslation()
  const [table, setTable] = useState(false)
  const [pointed, setPointed] = useState<number>()
  const about = pointed ?? chosen
  const total = (side: keyof Sums) => months.reduce((sum, month) => sum + month[side], 0)
  const amountOf = (side: keyof Sums) => (about ? months[about - 1][side] : total(side))
  const nameOf = (month: number) => formatMonth(`${year}-${String(month).padStart(2, '0')}`, i18n.language)

  return (
    <section aria-label={t('savings.byMonth')} className="flex w-full min-w-0 flex-col gap-4">
      <div className="h-6">
        <FadingText text={about ? nameOf(about) : t('savings.wholeYear')} className="font-medium" />
      </div>
      <dl className="grid grid-cols-2 gap-4">
        {SIDES.map(({ side, color }) => (
          <Side key={side} name={t(`savings.${side}`)} color={color} amount={amountOf(side)} year={year} />
        ))}
      </dl>
      {table ? (
        <Table months={months} nameOf={nameOf} />
      ) : (
        <Bars year={year} months={months} about={about} chosen={chosen} nameOf={nameOf} onChoose={onChoose} onPoint={setPointed} />
      )}
      <Button type="button" variant="ghost" className="-ml-4 self-start" onClick={() => setTable(!table)}>
        {t(table ? 'savings.asChart' : 'savings.asTable')}
      </Button>
    </section>
  )
}

function Side({ name, color, amount, year }: { name: string; color: string; amount: number; year: number }) {
  const { i18n } = useTranslation()
  const shown = useCounted(amount, String(year))
  return (
    <div>
      <dt className="flex items-center gap-2 text-sm text-muted-foreground">
        <span aria-hidden className="size-2.5 rounded-full" style={{ background: color }} />
        {name}
      </dt>
      <dd className="text-xl tabular-nums">{formatMoney(shown, i18n.language)}</dd>
    </div>
  )
}

type BarsProps = Props & {
  /** The month the numbers are about: the others step back. */
  about?: number
  nameOf: (month: number) => string
  onPoint: (month?: number) => void
}

function Bars({ year, months, about, chosen, nameOf, onChoose, onPoint }: BarsProps) {
  const { t, i18n } = useTranslation()
  const letter = new Intl.DateTimeFormat(localeFor(i18n.language), { month: 'narrow', timeZone: 'UTC' })
  const money = (cents: number) => formatMoney(cents, i18n.language)
  const top = roundUp(Math.max(...months.map((m) => m.in)))
  const bottom = roundUp(Math.max(...months.map((m) => m.out)))
  // Without any money there is still a line to stand on.
  const whole = top + bottom || 1
  const percent = (cents: number) => `${(cents / whole) * 100}%`

  return (
    <div className="relative pt-5" onPointerLeave={() => onPoint(undefined)}>
      {/* The lines say how high the chart is; the amounts of the months are above it. */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-5 h-48 text-xs text-muted-foreground">
        {top > 0 && (
          <div className="absolute inset-x-0 top-0 border-t border-foreground/10">
            <span className="absolute -top-4.5 left-0 tabular-nums">{money(top)}</span>
          </div>
        )}
        <div className="absolute inset-x-0 border-t border-foreground/30" style={{ top: percent(top) }} />
        {bottom > 0 && <div className="absolute inset-x-0 bottom-0 border-t border-foreground/10" />}
      </div>
      <div role="group" aria-label={t('savings.byMonth')} className="relative grid grid-cols-12">
        {months.map((sums, i) => {
          const month = i + 1
          const words = SIDES.map(({ side }) => `${t(`savings.${side}`)} ${money(sums[side])}`).join(', ')
          return (
            <button
              key={month}
              type="button"
              aria-pressed={chosen === month}
              aria-label={`${nameOf(month)}: ${words}`}
              onClick={() => onChoose(chosen === month ? undefined : month)}
              onPointerEnter={(e) => e.pointerType === 'mouse' && onPoint(month)}
              onFocus={(e) => e.currentTarget.matches(':focus-visible') && onPoint(month)}
              onBlur={() => onPoint(undefined)}
              className="group relative flex flex-col items-center rounded-lg outline-none transition-colors hover:bg-foreground/5 focus-visible:ring-3 focus-visible:ring-ring"
            >
              <span
                aria-hidden
                className={cn(
                  'relative h-48 w-full transition-opacity duration-300 motion-reduce:transition-none',
                  about !== undefined && about !== month && 'opacity-40',
                )}
              >
                {SIDES.map(({ side, color }) => (
                  <span
                    key={side}
                    className={cn(
                      'absolute left-1/2 w-3/5 max-w-5 -translate-x-1/2 transition-[height,top,bottom] duration-700 ease-out motion-reduce:transition-none',
                      side === 'in' ? 'rounded-t' : 'rounded-b',
                    )}
                    style={{
                      background: color,
                      height: percent(sums[side]),
                      ...(side === 'in' ? { bottom: percent(bottom) } : { top: percent(top) }),
                    }}
                  />
                ))}
              </span>
              <span
                aria-hidden
                className="mt-1 grid size-7 place-items-center rounded-full text-sm text-muted-foreground group-aria-pressed:bg-primary group-aria-pressed:text-primary-foreground"
              >
                {letter.format(new Date(Date.UTC(year, i, 1)))}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

const COLUMNS = ['in', 'out', 'movedIn', 'movedOut'] as const

function Table({ months, nameOf }: { months: Sums[]; nameOf: (month: number) => string }) {
  const { t, i18n } = useTranslation()
  // Moves between savings have a column only where there are any.
  const columns = COLUMNS.filter((side, i) => i < 2 || months.some((m) => m[side] > 0))
  const rows = months.map((sums, i) => ({ sums, month: i + 1 })).filter(({ sums }) => COLUMNS.some((side) => sums[side] > 0))
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b text-left align-bottom text-muted-foreground">
          <th className="py-2 pr-2 font-normal">{t('savings.month')}</th>
          {columns.map((side) => (
            <th key={side} className="py-2 pl-2 text-right font-normal">
              {t(`savings.${side}`)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ sums, month }) => (
          <tr key={month}>
            <th className="py-1.5 pr-2 text-left font-normal">{nameOf(month)}</th>
            {columns.map((side) => (
              <td key={side} className="py-1.5 pl-2 text-right tabular-nums">
                {sums[side] ? formatMoney(sums[side], i18n.language) : '–'}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
