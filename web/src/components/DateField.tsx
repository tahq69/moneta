import { CalendarIcon } from 'lucide-react'
import { useId, useState } from 'react'
import { enGB, lv, ru } from 'react-day-picker/locale'
import { useTranslation } from 'react-i18next'

import { Calendar } from '@/components/ui/calendar'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { formatDate } from '@/lib/format'

type Props = {
  label: string
  hint?: string
  /** "2026-03-05" */
  value: string
  onValueChange: (date: string) => void
  /** Earlier days cannot be chosen. */
  first?: string
  /** Later days cannot be chosen. */
  last?: string
}

const LOCALES = { en: enGB, lv, ru }

// The calendar works with days on this device's clock, the app with days without a clock.
const dayOf = (iso: string) => {
  const [year, month, day] = iso.split('-').map(Number)
  return new Date(year, month - 1, day)
}
const isoOf = (day: Date) =>
  [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((part) => String(part).padStart(2, '0')).join('-')

/** A day, chosen in a calendar that speaks the language of the page. */
export function DateField({ label, hint, value, onValueChange, first, last }: Props) {
  const { i18n } = useTranslation()
  const id = useId()
  const [open, setOpen] = useState(false)
  return (
    <Field>
      <FieldLabel id={`${id}-label`} htmlFor={id}>
        {label}
      </FieldLabel>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            id={id}
            type="button"
            aria-labelledby={`${id}-label ${id}-value`}
            aria-describedby={hint ? `${id}-hint` : undefined}
            className="flex h-11 items-center gap-3 rounded-lg border border-input px-4 text-left text-base tabular-nums transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30"
          >
            <span id={`${id}-value`} className="flex-1">
              {formatDate(value, i18n.language)}
            </span>
            <CalendarIcon aria-hidden className="size-4 text-muted-foreground" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" aria-label={label} className="w-auto rounded-3xl p-3">
          <Calendar
            mode="single"
            required
            autoFocus
            locale={LOCALES[i18n.language as keyof typeof LOCALES] ?? enGB}
            defaultMonth={dayOf(value)}
            selected={dayOf(value)}
            disabled={[...(first ? [{ before: dayOf(first) }] : []), ...(last ? [{ after: dayOf(last) }] : [])]}
            className="[--cell-size:--spacing(10)]"
            onSelect={(day) => {
              onValueChange(isoOf(day))
              setOpen(false)
            }}
          />
        </PopoverContent>
      </Popover>
      {hint && <FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>}
    </Field>
  )
}
