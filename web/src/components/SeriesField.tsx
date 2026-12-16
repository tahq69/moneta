import { PlusIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { SelectField } from '@/components/SelectField'
import type { Series } from '@/lib/recurring'

type Props = {
  label: string
  hint?: string
  error?: string
  series: Series[]
  value: number | 'new' | undefined
  onValueChange: (series: number | 'new') => void
}

/** One of the recurring payments, or a new one. Those that ended come last. */
export function SeriesField({ series, ...field }: Props) {
  const { t, i18n } = useTranslation()
  const sorted = series.toSorted(
    (a, b) => Number(!!a.ended) - Number(!!b.ended) || a.name.localeCompare(b.name, i18n.language),
  )
  return (
    <SelectField<number | 'new'>
      {...field}
      placeholder={t('recurring.choose')}
      options={[
        { value: 'new', label: t('recurring.aNewOne'), icon: <PlusIcon aria-hidden strokeWidth={1.5} /> },
        ...sorted.map(({ id, name }) => ({ value: id, label: name })),
      ]}
    />
  )
}
