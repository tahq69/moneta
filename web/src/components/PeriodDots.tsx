import { useTranslation } from 'react-i18next'

import { formatDate } from '@/lib/format'
import { type Every, periodsOf } from '@/lib/recurring'

type Props = {
  /** The days of the payments: "2026-03-05". */
  dates: string[]
  every: Every
}

/** How regular it is: a dot for each time it should have come, hollow where nothing did. */
export function PeriodDots({ dates, every }: Props) {
  const { t, i18n } = useTranslation()
  const periods = periodsOf(dates, every)
  if (periods.length < 2) return null
  const missing = periods.filter((p) => !p.paid)
  const day = (date: string) => formatDate(date, i18n.language)
  return (
    <div className="text-sm text-muted-foreground">
      <div aria-hidden className="flex items-center gap-1.5">
        {periods.map(({ date, paid }) => (
          <span
            key={date}
            className={`size-3 rounded-full ${paid ? 'bg-foreground' : 'border-[1.5px] border-muted-foreground'}`}
          />
        ))}
      </div>
      <p className="mt-1.5">
        {day(periods[0].date)} – {day(periods.at(-1)!.date)}
        {missing.length > 0 && ` · ${t('recurring.gaps', { count: missing.length })}`}
      </p>
    </div>
  )
}
