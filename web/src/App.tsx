import { RouterProvider } from '@tanstack/react-router'
import { useTheme } from 'next-themes'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { useSetupPacks } from '@/api/rules'
import { useEnterApp, useRestoreFirstRun, useSession, useSetUp } from '@/api/session'
import { FormError } from '@/components/FormError'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { type Language, setLanguage, storedLanguage } from '@/lib/i18n'
import { LoginPage } from '@/pages/LoginPage'
import { setupBody, SetupWizard } from '@/pages/SetupWizard'
import { router as appRouter } from '@/router'

// Decides between the first run, the login and the app. The address stays as it is, so
// after the login people land on the page they asked for.
export default function App({ router = appRouter }: { router?: typeof appRouter }) {
  const { t } = useTranslation()
  const { setTheme } = useTheme()
  const session = useSession()
  const user = session.data?.user
  const defaultLanguage = session.data?.defaultLanguage

  // The user's saved choices win over what this browser remembers, once per login or
  // page load. Later changes go the other way: browser first, then saved.
  const userId = user?.id
  useEffect(() => {
    if (user) {
      setLanguage(user.language)
      setTheme(user.theme)
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])

  // Nobody chose a language in this browser yet: show the login in the household's.
  useEffect(() => {
    if (defaultLanguage && !storedLanguage()) setLanguage(defaultLanguage)
  }, [defaultLanguage])

  if (session.isPending) {
    return (
      <main className="flex min-h-svh items-center justify-center">
        <Spinner className="size-6" aria-label={t('app.loading')} />
      </main>
    )
  }
  if (!session.data) {
    return (
      <main className="mx-auto flex min-h-svh max-w-md flex-col items-start justify-center gap-4 p-4">
        <FormError message={session.error?.message} />
        <Button onClick={() => void session.refetch()}>{t('app.tryAgain')}</Button>
      </main>
    )
  }
  if (session.data.setupRequired) return <FirstRun router={router} />
  if (!user) return <LoginPage />
  return <RouterProvider router={router} />
}

/** The first-run wizard on the server. Without the ready-made rules (they could not be loaded) it has no step for them. */
function FirstRun({ router }: { router: typeof appRouter }) {
  const { i18n } = useTranslation()
  const setUp = useSetUp()
  const restore = useRestoreFirstRun()
  const enter = useEnterApp()
  const ready = useSetupPacks()
  return (
    <SetupWizard
      packs={ready.data?.packs}
      categories={ready.data?.categories}
      onFinish={(answers) => setUp.mutateAsync(setupBody(answers, i18n.language as Language))}
      onRestore={(file) => restore.mutateAsync(file)}
      onOpen={(to) => void router.navigate({ to }).then(enter)}
    />
  )
}
