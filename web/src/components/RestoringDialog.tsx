import { useTranslation } from 'react-i18next'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Spinner } from '@/components/ui/spinner'

type Props = {
  /** Undefined: nothing is being restored. */
  state: 'working' | 'done' | undefined
  onLogIn: () => void
}

/** Covers the page while the budget is replaced. After it everybody logs in again, as it was in the backup. */
export function RestoringDialog({ state, onLogIn }: Props) {
  const { t } = useTranslation()
  const done = state === 'done'
  return (
    <AlertDialog open={!!state}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            {!done && <Spinner aria-hidden />}
            {t(done ? 'wizard.restore.doneTitle' : 'backups.restoring')}
          </AlertDialogTitle>
          <AlertDialogDescription>{t(done ? 'backups.restored' : 'backups.restoringHint')}</AlertDialogDescription>
        </AlertDialogHeader>
        {done && (
          <AlertDialogFooter>
            <AlertDialogAction onClick={onLogIn}>{t('login.submit')}</AlertDialogAction>
          </AlertDialogFooter>
        )}
      </AlertDialogContent>
    </AlertDialog>
  )
}
