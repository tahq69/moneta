import { useTranslation } from 'react-i18next'

import { useSession } from '@/api/session'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export function GeneralPage() {
  const { t } = useTranslation()
  const session = useSession()
  return (
    <Card className="max-w-xl">
      <CardHeader>
        <CardTitle>{t('settings.about')}</CardTitle>
        <CardDescription>{t('app.version', { version: session.data?.version })}</CardDescription>
      </CardHeader>
    </Card>
  )
}
