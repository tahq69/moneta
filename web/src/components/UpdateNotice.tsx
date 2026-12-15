import { Link, useLocation } from '@tanstack/react-router'
import { SparklesIcon, XIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useUpdate } from '@/api/update'
import { Button } from '@/components/ui/button'

/** A slim bar that says a newer version exists. Closing it hides it until the next start. */
export function UpdateNotice() {
  const { t } = useTranslation()
  const { data } = useUpdate()
  const [closed, setClosed] = useState(false)
  const onUpdatePage = useLocation({ select: (l) => l.pathname === '/settings/general' })
  const version = data?.available?.version
  if (!version || closed || onUpdatePage) return null

  return (
    <div role="status" className="flex items-center gap-2 border-b bg-muted px-4 py-2 text-sm md:px-6">
      <SparklesIcon className="size-4 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1">
        {t('update.available', { version })}{' '}
        <Link to="/settings/general" className="font-medium underline underline-offset-4">
          {t('update.see')}
        </Link>
      </p>
      <Button variant="ghost" size="icon-sm" aria-label={t('update.hide')} onClick={() => setClosed(true)}>
        <XIcon />
      </Button>
    </div>
  )
}
