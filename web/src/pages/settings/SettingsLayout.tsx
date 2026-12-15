import { Link, Outlet } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { Panel } from '@/components/Panel'
import { SETTINGS_SECTIONS } from '@/lib/nav'

export function SettingsLayout() {
  const { t } = useTranslation()
  return (
    <div className="flex flex-1 flex-col gap-4 md:flex-row md:gap-8">
      <nav aria-label={t('nav.settings')} className="md:w-52 md:shrink-0">
        <ul className="flex flex-wrap gap-1 md:flex-col">
          {SETTINGS_SECTIONS.map(({ to, title }) => (
            <li key={to}>
              <Link
                to={to}
                className="block rounded-full px-3 py-2 md:px-4 outline-none transition-colors hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring data-[status=active]:bg-primary data-[status=active]:text-primary-foreground"
              >
                {t(title)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <Panel className="flex min-w-0 flex-1 flex-col">
        <Outlet />
      </Panel>
    </div>
  )
}
