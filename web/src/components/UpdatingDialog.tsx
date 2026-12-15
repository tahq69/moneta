import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { runningVersion } from '@/api/update'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Spinner } from '@/components/ui/spinner'

const LOOK_EVERY = 2_000
const LONG_WAIT = 3 * 60_000

type Props = {
  open: boolean
  started: boolean
  from: string
  /** How long to wait, in milliseconds, before telling the user what to do. */
  longWait?: number
}

/**
 * Covers the page during an update. Once the installer has `started`, it waits for the
 * server to come back with another version than `from` and opens the new UI.
 */
export function UpdatingDialog({ open, started, from, longWait = LONG_WAIT }: Props) {
  const { t } = useTranslation()
  const [late, setLate] = useState(false)

  useEffect(() => {
    if (!started) return
    const look = setInterval(() => {
      void runningVersion().then((version) => {
        if (version && version !== from) window.location.reload()
      })
    }, LOOK_EVERY)
    const giveUp = setTimeout(() => setLate(true), longWait)
    return () => {
      clearInterval(look)
      clearTimeout(giveUp)
    }
  }, [started, from, longWait])

  return (
    <AlertDialog open={open}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            {!late && <Spinner aria-hidden />}
            {t(late ? 'update.lateTitle' : 'update.installingTitle')}
          </AlertDialogTitle>
          <AlertDialogDescription>{t(late ? 'update.late' : 'update.installing')}</AlertDialogDescription>
        </AlertDialogHeader>
      </AlertDialogContent>
    </AlertDialog>
  )
}
