import { useTranslation } from 'react-i18next'

import { TogglePill } from '@/components/TogglePill'
import { LANGUAGE_NAMES, LANGUAGES, setLanguage } from '@/lib/i18n'

/** The languages as buttons, for the pages before the login. */
export function LanguagePicker() {
  const { t, i18n } = useTranslation()
  return (
    <div role="group" aria-label={t('preferences.language')} className="glass flex rounded-full p-1">
      {LANGUAGES.map((language) => (
        <TogglePill
          key={language}
          quiet
          lang={language}
          pressed={i18n.language === language}
          onClick={() => setLanguage(language)}
        >
          {LANGUAGE_NAMES[language]}
        </TogglePill>
      ))}
    </div>
  )
}
