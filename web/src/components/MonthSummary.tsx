import { useTranslation } from 'react-i18next'

import { MoneyRing, type RingPart } from '@/components/MoneyRing'
import type { CategoryView } from '@/lib/categories'
import { monthInWords, type MonthSummary as Summary } from '@/lib/transactions'

type Props = {
  /** "2026-11", "2026", or "all". Another one turns the ring: forward for a later time, back for an earlier one. */
  month: string
  summary: Summary
  categories: Map<number, CategoryView>
  chosen?: PartId
  /** Pressing the chosen one again gives undefined. */
  onChoose: (part?: PartId) => void
}

/** What went to savings is not spent, so a month has no such part. */
export type PartId = Exclude<RingPart, 'savings'>

/** Where the money of a month went. Choosing a part of it is choosing a category for the page. */
export function MonthSummary({ month, summary, onChoose, ...ring }: Props) {
  const { t, i18n } = useTranslation()
  return (
    <MoneyRing
      label={t('summary.title')}
      period={month}
      parts={summary.parts}
      words={monthInWords(summary, t, i18n.language)}
      onChoose={(part) => part !== 'savings' && onChoose(part)}
      {...ring}
    />
  )
}
