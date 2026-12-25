import { useTranslation } from 'react-i18next'

import { PanelSection } from '@/components/PanelSection'
import { RecentCategoriesField } from '@/components/RecentCategoriesField'
import { SelectField } from '@/components/SelectField'
import { FieldGroup } from '@/components/ui/field'
import { LANGUAGE_NAMES, LANGUAGES } from '@/lib/i18n'
import { THEMES, usePreferences } from '@/lib/usePreferences'

/** The person's own choices about how Moneta speaks and looks. Each is saved as it is made. */
export function LookSection() {
  const { t } = useTranslation()
  const { language, theme, chooseLanguage, chooseTheme } = usePreferences()

  return (
    <PanelSection title={t('profile.look')} description={t('profile.lookDescription')}>
      <FieldGroup className="max-w-md">
        <SelectField
          label={t('preferences.language')}
          options={LANGUAGES.map((value) => ({ value, label: LANGUAGE_NAMES[value] }))}
          value={language}
          onValueChange={chooseLanguage}
        />
        <SelectField
          label={t('preferences.theme')}
          options={THEMES.map((value) => ({ value, label: t(`preferences.${value}`) }))}
          value={theme}
          onValueChange={chooseTheme}
        />
        <RecentCategoriesField />
      </FieldGroup>
    </PanelSection>
  )
}
