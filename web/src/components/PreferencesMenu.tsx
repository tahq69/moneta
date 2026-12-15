import { Link } from '@tanstack/react-router'
import { LogOutIcon, SlidersHorizontalIcon, UserIcon } from 'lucide-react'
import { useTheme } from 'next-themes'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { type Theme, useLogOut, useSession, useUpdateProfile } from '@/api/session'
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
import { type Language, LANGUAGE_NAMES, LANGUAGES, setLanguage } from '@/lib/i18n'

const THEMES: Theme[] = ['light', 'dark', 'system']

export function PreferencesMenu() {
  const { t, i18n } = useTranslation()
  const { theme, setTheme } = useTheme()
  const session = useSession()
  const updateProfile = useUpdateProfile()
  const logOut = useLogOut()

  // Both take effect at once in this browser and are saved for the user.
  const save = (change: { language?: Language; theme?: Theme }) =>
    updateProfile.mutate(change, { onError: () => toast.error(t('preferences.saveFailed')) })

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
          value={i18n.language}
          onValueChange={(value) => {
            setLanguage(value as Language)
            save({ language: value as Language })
          }}
        >
          {LANGUAGES.map((language) => (
            <DropdownMenuRadioItem key={language} value={language} lang={language}>
              {LANGUAGE_NAMES[language]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{t('preferences.theme')}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={theme}
          onValueChange={(value) => {
            setTheme(value)
            save({ theme: value as Theme })
          }}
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
