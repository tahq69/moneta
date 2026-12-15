import { Link, Outlet } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { SETTINGS_SECTIONS } from '@/lib/nav'

export function SettingsLayout() {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-6 md:flex-row">
      <nav aria-label={t('nav.settings')} className="md:w-48 md:shrink-0">
        <ul className="flex flex-wrap gap-1 md:flex-col">
          {SETTINGS_SECTIONS.map(({ to, title }) => (
            <li key={to}>
              <Link
                to={to}
                className="block rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground data-[status=active]:bg-muted data-[status=active]:font-medium data-[status=active]:text-foreground"
              >
                {t(title)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-w-0 flex-1">
        <Outlet />
      </div>
    </div>
  )
}
