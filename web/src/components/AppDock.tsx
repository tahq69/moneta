import { Link, useLocation } from '@tanstack/react-router'
import { EllipsisIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { SECTIONS } from '@/lib/nav'

const ON_PHONE = 4 // the rest is behind "More"

const item =
  'grid h-12 w-14 shrink-0 place-items-center rounded-2xl outline-none transition-colors hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring md:size-11.5 [&_svg]:size-6 md:[&_svg]:size-5'
const active = 'bg-primary text-primary-foreground hover:bg-primary'

/** The main menu: icons that float at the left, and at the bottom on phones. */
export function AppDock() {
  const { t } = useTranslation()
  const path = useLocation({ select: (l) => l.pathname })
  const isActive = (to: string) => path === to || (to !== '/' && path.startsWith(`${to}/`))
  const rest = SECTIONS.slice(ON_PHONE)

  return (
    <nav
      aria-label={t('nav.label')}
      className="glass fixed inset-x-4 bottom-4 z-20 flex justify-around rounded-3xl p-2 max-md:bg-background/90 md:inset-x-auto md:top-1/2 md:bottom-auto md:left-5 md:max-h-[calc(100svh-2rem)] md:-translate-y-1/2 md:flex-col md:justify-start md:gap-1 md:overflow-y-auto md:rounded-[1.75rem]"
    >
      {SECTIONS.map(({ to, title, icon: Icon }, i) => (
        <Tooltip key={to}>
          <TooltipTrigger asChild>
            <Link
              to={to}
              aria-label={t(title)}
              className={`${item} ${isActive(to) ? active : ''} ${i >= ON_PHONE ? 'max-md:hidden' : ''}`}
            >
              <Icon aria-hidden />
            </Link>
          </TooltipTrigger>
          <TooltipContent side="right" sideOffset={10} className="text-sm max-md:hidden">
            {t(title)}
          </TooltipContent>
        </Tooltip>
      ))}
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={t('nav.more')}
          className={`${item} md:hidden ${rest.some((s) => isActive(s.to)) ? active : ''}`}
        >
          <EllipsisIcon aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" side="top" sideOffset={16} collisionPadding={16} className="w-56">
          {rest.map(({ to, title, icon: Icon }) => (
            <DropdownMenuItem key={to} asChild>
              <Link to={to}>
                <Icon aria-hidden />
                {t(title)}
              </Link>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </nav>
  )
}
