import { useTheme } from 'next-themes'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { type Theme, useUpdateProfile } from '@/api/session'
import { type Language, setLanguage } from '@/lib/i18n'

export const THEMES: Theme[] = ['light', 'dark', 'system']

/**
 * The language and theme of the person, for every place that changes them. A choice takes effect at once in this
 * browser and is saved for the user.
 */
export function usePreferences() {
  const { t, i18n } = useTranslation()
  const { theme, setTheme } = useTheme()
  const updateProfile = useUpdateProfile()

  const save = (change: { language?: Language; theme?: Theme }) =>
    updateProfile.mutate(change, { onError: () => toast.error(t('preferences.saveFailed')) })

  return {
    language: i18n.language as Language,
    theme: theme as Theme,
    chooseLanguage(language: Language) {
      setLanguage(language)
      save({ language })
    },
    chooseTheme(theme: Theme) {
      setTheme(theme)
      save({ theme })
    },
  }
}
