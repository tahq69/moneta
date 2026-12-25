import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { TogglePill } from '@/components/TogglePill'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { formatMonth, localeFor } from '@/lib/format'
import { moveMonth } from '@/lib/transactions'

type Props = {
  /** "2026-11", a whole year "2026", or "all". */
  value: string
  /** The months that have payments, in any order. Only these can be chosen. */
  months: string[]
  onValueChange: (month: string) => void
  /** Always one month: it offers neither a whole year nor all of them together. */
  single?: boolean
}

/** The month, or the year, a page is about: one step at a time with the arrows, any other one from the list. */
export function MonthPicker({ value, months, onValueChange, single }: Props) {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  const sorted = months.toSorted()
  const all = value === 'all'
  const whole = value.length === 4
  // The arrows go from month to month, or from year to year, and jump over those without payments.
  const steps = whole ? [...new Set(sorted.map((m) => m.slice(0, 4)))] : sorted
  const before = steps.findLast((m) => m < value)
  const after = steps.find((m) => m > value)

  const arrow = (month: string | undefined, label: string, Icon: typeof ChevronLeftIcon) => (
    <Button
      variant="ghost"
      size="icon"
      aria-label={t(label)}
      disabled={!month}
      className={all ? 'invisible' : undefined}
      onClick={() => month && onValueChange(month)}
    >
      <Icon aria-hidden className="size-5" />
    </Button>
  )

  return (
    <div role="group" aria-label={t('months.label')} className="flex items-center gap-1">
      {arrow(before, whole ? 'months.yearBefore' : 'months.before', ChevronLeftIcon)}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="ghost" className="text-lg font-medium">
            {all ? t('months.all') : whole ? value : formatMonth(value, i18n.language)}
            <ChevronDownIcon aria-hidden />
          </Button>
        </PopoverTrigger>
        <PopoverContent aria-label={t('months.label')} className="w-80 gap-3 rounded-3xl p-4">
          <Year
            start={all ? (sorted.at(-1) ?? '') : value}
            chosen={value}
            months={sorted}
            single={single}
            onChoose={(month) => {
              setOpen(false)
              onValueChange(month)
            }}
          />
        </PopoverContent>
      </Popover>
      {arrow(after, whole ? 'months.yearAfter' : 'months.after', ChevronRightIcon)}
    </div>
  )
}

type YearProps = { start: string; chosen: string; months: string[]; single?: boolean; onChoose: (month: string) => void }

function Year({ start, chosen, months, single, onChoose }: YearProps) {
  const { t, i18n } = useTranslation()
  const [january, setJanuary] = useState(`${start.slice(0, 4)}-01`)
  const name = new Intl.DateTimeFormat(localeFor(i18n.language), { month: 'short', timeZone: 'UTC' })
  const year = january.slice(0, 4)
  const first = months[0]?.slice(0, 4) ?? year
  const last = months.at(-1)?.slice(0, 4) ?? year

  return (
    <>
      <div className="flex items-center justify-between">
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('months.yearBefore')}
          disabled={year <= first}
          onClick={() => setJanuary(moveMonth(january, -12))}
        >
          <ChevronLeftIcon aria-hidden className="size-5" />
        </Button>
        <div aria-live="polite" className="text-lg font-medium tabular-nums">
          {single ? (
            year
          ) : (
            <Button
              variant={chosen === year ? 'default' : 'secondary'}
              aria-pressed={chosen === year}
              disabled={!months.some((m) => m.startsWith(year))}
              onClick={() => onChoose(year)}
            >
              {t('months.wholeYear', { year })}
            </Button>
          )}
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('months.yearAfter')}
          disabled={year >= last}
          onClick={() => setJanuary(moveMonth(january, 12))}
        >
          <ChevronRightIcon aria-hidden className="size-5" />
        </Button>
      </div>
      <div className="grid grid-cols-3 gap-1">
        {Array.from({ length: 12 }, (_, i) => moveMonth(january, i)).map((month) => (
          <Button
            key={month}
            variant={month === chosen ? 'default' : 'ghost'}
            aria-pressed={month === chosen}
            disabled={!months.includes(month)}
            onClick={() => onChoose(month)}
          >
            {name.format(new Date(`${month}-01T00:00:00Z`))}
            <span className="sr-only">{year}</span>
          </Button>
        ))}
      </div>
      {!single && (
        <TogglePill pressed={chosen === 'all'} onClick={() => onChoose('all')}>
          {t('months.all')}
        </TogglePill>
      )}
    </>
  )
}
