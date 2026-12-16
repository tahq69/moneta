import { cn } from 'cn'
import { useTranslation } from 'react-i18next'

import { formatDay, formatMonth, localeFor } from '@/lib/format'
import { type Due, weeksOf } from '@/lib/recurring'
import { useTurn } from '@/lib/useTurn'

const ROOM = 3 // dots under a day
const WEEK = 3.375 // rem: a day and the gap under it

type Props = {
  /** "2026-11" */
  month: string
  /** "2026-11-18" */
  today: string
  dues: Due[]
  /** The colour of its category, if it has one. */
  colorOf: (due: Due) => string | undefined
  /** A day of the month: the list shows only what is due on it. */
  chosen?: string
  /** Pressing the chosen one again gives undefined. */
  onChoose: (day?: string) => void
}

/**
 * On which days of the month recurring payments come. A full dot is paid, a ring is still expected. With another
 * month its weeks push the old ones aside, one after another, and then the dots come.
 */
export function DueCalendar({ month, dues, ...days }: Props) {
  const { t, i18n } = useTranslation()
  const { back, moving, leaving } = useTurn(month, dues)
  const weekday = new Intl.DateTimeFormat(localeFor(i18n.language), { weekday: 'short', timeZone: 'UTC' })
  // The fifth of January 2026 is a Monday.
  const names = Array.from({ length: 7 }, (_, i) => weekday.format(new Date(Date.UTC(2026, 0, 5 + i))))

  return (
    <div role="group" aria-label={t('recurring.calendar', { month: formatMonth(month, i18n.language) })} className="w-full max-w-md">
      <div aria-hidden className="grid grid-cols-7 text-center text-xs text-muted-foreground">
        {names.map((name) => (
          <span key={name} className="pb-2 max-sm:text-[0.7rem] max-sm:tracking-tight">
            {name}
          </span>
        ))}
      </div>
      <div
        className={cn('relative transition-[height] duration-700 ease-out motion-reduce:transition-none', moving && 'overflow-x-clip')}
        style={{ height: `${weeksOf(month).length * WEEK}rem` }}
      >
        {leaving && <Days key={leaving.month} {...days} month={leaving.month} dues={leaving.value} back={back} left />}
        <Days key={month} {...days} month={month} dues={dues} back={back} entering={moving} />
      </div>
    </div>
  )
}

type DaysProps = Props & {
  back: boolean
  /** It comes in now. */
  entering?: boolean
  /** It is on its way out. */
  left?: boolean
}

/** Transitions and not animations: who goes through the months quickly turns them around on their way. */
function Days({ month, today, dues, colorOf, chosen, onChoose, back, entering, left }: DaysProps) {
  const { i18n } = useTranslation()
  return (
    <div inert={left} aria-hidden={left} className="absolute inset-x-0 top-0">
      {weeksOf(month).map((week, i) => (
        <div
          key={i}
          className={cn(
            'mb-1.5 grid grid-cols-7 transition-[translate,opacity] duration-600 ease-[cubic-bezier(0.3,0.8,0.2,1)] motion-reduce:transition-none',
            left && ['opacity-0', back ? 'translate-x-full' : '-translate-x-full'],
            entering && ['starting:opacity-0', back ? 'starting:-translate-x-full' : 'starting:translate-x-full'],
          )}
          style={{ transitionDelay: entering || left ? `${i * 45}ms` : undefined }}
        >
          {week.map((day, at) => {
            if (!day) return <span key={at} />
            const own = dues.filter((due) => due.date === day && due.state !== 'skipped')
            const number = Number(day.slice(8))
            const face = (
              <>
                <span
                  className={cn(
                    'grid size-7 place-items-center rounded-full tabular-nums',
                    day === today && 'ring-1 ring-foreground',
                    chosen === day && 'bg-primary text-primary-foreground',
                  )}
                >
                  {number}
                </span>
                <span aria-hidden className="mt-0.5 flex h-2 justify-center gap-1">
                  {own.slice(0, ROOM).map((due) => (
                    <span
                      key={due.key}
                      className={cn(
                        'size-2 rounded-full transition-[scale] duration-300 ease-[cubic-bezier(0.3,1.6,0.6,1)] motion-reduce:transition-none',
                        due.state !== 'paid' && 'border-2',
                        entering && 'starting:scale-0',
                      )}
                      style={{
                        ...(due.state === 'paid'
                          ? { background: colorOf(due) ?? 'var(--muted-foreground)' }
                          : { borderColor: due.state === 'late' ? 'var(--warning)' : (colorOf(due) ?? 'var(--muted-foreground)') }),
                        // Day after day, when the weeks have arrived.
                        transitionDelay: entering ? `${300 + number * 18}ms` : undefined,
                      }}
                    />
                  ))}
                </span>
              </>
            )
            const look = 'flex h-12 flex-col items-center rounded-xl pt-1 text-sm'
            if (own.length === 0) {
              return (
                <span key={day} className={cn(look, day !== today && 'text-muted-foreground')}>
                  {face}
                </span>
              )
            }
            return (
              <button
                key={day}
                type="button"
                aria-pressed={chosen === day}
                aria-label={`${formatDay(day, i18n.language)}: ${own.map((due) => due.name).join(', ')}`}
                onClick={() => onChoose(chosen === day ? undefined : day)}
                className={cn(
                  look,
                  'font-medium outline-none transition-colors hover:bg-foreground/5 focus-visible:ring-3 focus-visible:ring-ring',
                )}
              >
                {face}
              </button>
            )
          })}
        </div>
      ))}
    </div>
  )
}
