import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useSession, useUpdateProfile } from '@/api/session'
import { SelectField } from '@/components/SelectField'

/** How many categories "Used lately" shows to the person logged in. A choice is saved at once. */
export function RecentCategoriesField() {
  const { t } = useTranslation()
  const session = useSession()
  const updateProfile = useUpdateProfile()
  const options = Array.from({ length: 11 }, (_, n) => ({
    value: n,
    label: n === 0 ? t('recentCategories.none') : String(n),
  }))

  return (
    <SelectField
      label={t('recentCategories.label')}
      hint={t('recentCategories.description')}
      options={options}
      value={session.data?.user?.recentCategories}
      onValueChange={(recentCategories) =>
        updateProfile.mutate({ recentCategories }, { onError: () => toast.error(t('preferences.saveFailed')) })
      }
    />
  )
}
