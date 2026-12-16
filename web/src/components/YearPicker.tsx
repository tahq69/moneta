import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'

type Props = {
  value: number
  /** The years that have something to show, in any order. Only these can be chosen. */
  years: number[]
  onValueChange: (year: number) => void
}

/** The year a page is about. There are only a few, so the arrows are enough. */
export function YearPicker({ value, years, onValueChange }: Props) {
  const { t } = useTranslation()
  const sorted = years.toSorted((a, b) => a - b)
  const arrow = (year: number | undefined, label: string, Icon: typeof ChevronLeftIcon) => (
    <Button
      variant="ghost"
      size="icon"
      aria-label={t(label)}
      disabled={year === undefined}
      onClick={() => year !== undefined && onValueChange(year)}
    >
      <Icon aria-hidden className="size-5" />
    </Button>
  )
  return (
    <div role="group" aria-label={t('years.label')} className="flex items-center gap-1">
      {arrow(
        sorted.findLast((y) => y < value),
        'years.before',
        ChevronLeftIcon,
      )}
      <span aria-live="polite" className="min-w-14 text-center text-lg font-medium tabular-nums">
        {value}
      </span>
      {arrow(
        sorted.find((y) => y > value),
        'years.after',
        ChevronRightIcon,
      )}
    </div>
  )
}
