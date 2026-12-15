import { useTranslation } from 'react-i18next'

import { FormError } from '@/components/FormError'
import { Button } from '@/components/ui/button'

/** Takes the place of what could not be loaded. */
export function LoadFailed({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useTranslation()
  return (
    <div className="flex max-w-md flex-col items-start gap-4">
      <FormError message={message} />
      <Button onClick={onRetry}>{t('app.tryAgain')}</Button>
    </div>
  )
}
