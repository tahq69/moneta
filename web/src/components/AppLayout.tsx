import { Outlet, useMatches } from '@tanstack/react-router'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { AppDock } from '@/components/AppDock'
import { NewsNotice } from '@/components/NewsNotice'
import { PreferencesMenu } from '@/components/PreferencesMenu'
import { UpdateNotice } from '@/components/UpdateNotice'

export function AppLayout() {
  return (
    <>
      <AppDock />
      <main className="flex min-h-svh max-w-[100rem] flex-col gap-4 px-4 pt-4 pb-28 md:gap-6 md:pt-5 md:pr-8 md:pb-8 md:pl-28">
        <Header />
        <UpdateNotice />
        <NewsNotice />
        <Outlet />
      </main>
    </>
  )
}

function Header() {
  const { t } = useTranslation()
  // The innermost route with a title names the page.
  const titleKey = useMatches({
    select: (matches) => matches.findLast((m) => m.staticData.title)?.staticData.title,
  })
  const title = t(titleKey ?? 'notFound.title')

  useEffect(() => {
    document.title = `${title} · ${t('app.name')}`
  }, [title, t])

  return (
    <header className="flex min-h-12 items-center gap-3">
      <img src="/favicon.svg" alt="" className="fixed top-6 left-8.5 size-9 max-md:hidden [@media(max-height:34rem)]:hidden" />
      <h1 className="min-w-0 flex-1 truncate pl-1 text-2xl font-medium tracking-tight md:pl-0 md:text-3xl">{title}</h1>
      <PreferencesMenu />
    </header>
  )
}
