import { Link } from '@tanstack/react-router'
import { LogOutIcon, SlidersHorizontalIcon, UserIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { type Theme, useLogOut, useSession } from '@/api/session'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { type Language, LANGUAGE_NAMES, LANGUAGES } from '@/lib/i18n'
import { THEMES, usePreferences } from '@/lib/usePreferences'

export function PreferencesMenu() {
  const { t } = useTranslation()
  const { language, theme, chooseLanguage, chooseTheme } = usePreferences()
  const session = useSession()
  const logOut = useLogOut()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t('preferences.open')}>
          <SlidersHorizontalIcon className="size-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" collisionPadding={16} className="w-56">
        <DropdownMenuLabel>{t('preferences.language')}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={language}
          onValueChange={(value) => chooseLanguage(value as Language)}
        >
          {LANGUAGES.map((value) => (
            <DropdownMenuRadioItem key={value} value={value} lang={value}>
              {LANGUAGE_NAMES[value]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{t('preferences.theme')}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={theme}
          onValueChange={(value) => chooseTheme(value as Theme)}
        >
          {THEMES.map((value) => (
            <DropdownMenuRadioItem key={value} value={value}>
              {t(`preferences.${value}`)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{session.data?.user?.displayName}</DropdownMenuLabel>
        <DropdownMenuItem asChild>
          <Link to="/settings/profile">
            <UserIcon />
            {t('settings.profile')}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => logOut.mutate(undefined, { onError: (e) => toast.error(e.message) })}>
          <LogOutIcon />
          {t('login.logout')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
