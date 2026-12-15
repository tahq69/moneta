import { HourglassIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'

/** Stands in for a section until its milestone builds it. `text` is an i18n key. */
export function EmptyPage({ text }: { text: string }) {
  const { t } = useTranslation()
  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <HourglassIcon />
        </EmptyMedia>
        <EmptyTitle>{t('empty.title')}</EmptyTitle>
        <EmptyDescription>
          {t(text)} {t('empty.soon')}
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}
