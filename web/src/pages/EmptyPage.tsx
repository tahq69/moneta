import { HourglassIcon, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'

/** Stands in for a section until its milestone builds it. `text` is an i18n key. */
export function EmptyPage({ text, icon: Icon = HourglassIcon }: { text: string; icon?: LucideIcon }) {
  const { t } = useTranslation()
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia className="size-24 rounded-full bg-secondary">
          <Icon aria-hidden className="size-9" strokeWidth={1.5} />
        </EmptyMedia>
        <EmptyTitle className="text-2xl">{t('empty.title')}</EmptyTitle>
        <EmptyDescription className="text-base">
          {t(text)} {t('empty.soon')}
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}
