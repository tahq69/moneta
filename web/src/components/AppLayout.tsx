import { Outlet, useMatches } from '@tanstack/react-router'
import { PanelLeftIcon } from 'lucide-react'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { AppSidebar } from '@/components/AppSidebar'
import { PreferencesMenu } from '@/components/PreferencesMenu'
import { UpdateNotice } from '@/components/UpdateNotice'
import { Button } from '@/components/ui/button'
import { SidebarInset, SidebarProvider, useSidebar } from '@/components/ui/sidebar'

export function AppLayout() {
  // The sidebar component saves its state in this cookie but does not read it back.
  const collapsed = document.cookie.split('; ').includes('sidebar_state=false')
  return (
    <SidebarProvider defaultOpen={!collapsed}>
      <AppSidebar />
      <SidebarInset>
        <Header />
        <UpdateNotice />
        <div className="w-full max-w-6xl p-4 md:p-6">
          <Outlet />
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}

function Header() {
  const { t } = useTranslation()
  const { toggleSidebar } = useSidebar()
  // The innermost route with a title names the page.
  const titleKey = useMatches({
    select: (matches) => matches.findLast((m) => m.staticData.title)?.staticData.title,
  })
  const title = t(titleKey ?? 'notFound.title')

  useEffect(() => {
    document.title = `${title} · ${t('app.name')}`
  }, [title, t])

  return (
    <header className="sticky top-0 z-10 flex h-14 items-center gap-2 border-b bg-background px-3 md:px-5">
      <Button variant="ghost" size="icon" aria-label={t('nav.toggle')} onClick={toggleSidebar}>
        <PanelLeftIcon />
      </Button>
      <h1 className="min-w-0 flex-1 truncate text-base font-semibold">{title}</h1>
      <PreferencesMenu />
    </header>
  )
}
