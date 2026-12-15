import { Link, useLocation } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar'
import { SECTIONS } from '@/lib/nav'

export function AppSidebar() {
  const { t } = useTranslation()
  const { setOpenMobile } = useSidebar()
  const path = useLocation({ select: (l) => l.pathname })
  const isActive = (to: string) => path === to || (to !== '/' && path.startsWith(`${to}/`))

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <div className="flex h-8 items-center gap-2 px-1 font-semibold">
          <img src="/favicon.svg" alt="" className="size-6 shrink-0" />
          <span className="group-data-[collapsible=icon]:hidden">{t('app.name')}</span>
        </div>
      </SidebarHeader>
      <SidebarContent>
        <nav aria-label={t('nav.label')}>
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                {SECTIONS.map(({ to, title, icon: Icon }) => (
                  <SidebarMenuItem key={to}>
                    <SidebarMenuButton asChild isActive={isActive(to)} tooltip={t(title)}>
                      <Link to={to} onClick={() => setOpenMobile(false)}>
                        <Icon />
                        <span>{t(title)}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </nav>
      </SidebarContent>
    </Sidebar>
  )
}
