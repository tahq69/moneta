import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { LANGUAGE_NAMES, LANGUAGES, setLanguage } from '@/lib/i18n'

/** The languages as buttons, for the pages before the login. */
export function LanguagePicker() {
  const { t, i18n } = useTranslation()
  return (
    <div role="group" aria-label={t('preferences.language')} className="flex flex-wrap gap-2">
      {LANGUAGES.map((language) => (
        <Button
          key={language}
          type="button"
          lang={language}
          variant={i18n.language === language ? 'default' : 'outline'}
          aria-pressed={i18n.language === language}
          onClick={() => setLanguage(language)}
        >
          {LANGUAGE_NAMES[language]}
        </Button>
      ))}
    </div>
  )
}
