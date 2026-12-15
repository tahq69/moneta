import { cn } from 'cn'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'

type Props = {
  /** The button that asks. */
  children: ReactNode
  title: string
  text: string
  action: string
  onConfirm: () => void
  /** A second, milder way to do it. */
  other?: { action: string; onConfirm: () => void }
}

/** Asks before something that cannot be undone. */
export function ConfirmDialog({ children, title, text, action, onConfirm, other }: Props) {
  const { t } = useTranslation()
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{children}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{text}</AlertDialogDescription>
        </AlertDialogHeader>
        {/* Three buttons with long names do not fit next to each other. */}
        <AlertDialogFooter className={cn(other && 'sm:flex-col-reverse')}>
          <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
          {other && (
            <AlertDialogAction variant="secondary" onClick={other.onConfirm}>
              {other.action}
            </AlertDialogAction>
          )}
          <AlertDialogAction variant="destructive" onClick={onConfirm}>
            {action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
