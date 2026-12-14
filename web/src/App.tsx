import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { api } from '@/api/client'

// Placeholder shell. M0 replaces it with the layout (sidebar, header,
// preferences), the login and the first-run step (docs/spec.md §11, M0).
export default function App() {
  const { t } = useTranslation()
  const health = useQuery({
    queryKey: ['health'],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/health')
      if (error) throw error
      return data
    },
  })

  return (
    <main className="mx-auto flex min-h-svh max-w-6xl flex-col gap-2 p-6">
      <h1 className="text-2xl font-semibold">{t('app.name')}</h1>
      <p className="text-muted-foreground">{t('app.tagline')}</p>
      {health.data && (
        <p className="text-sm text-muted-foreground">
          {t('app.serverVersion', { version: health.data.version })}
        </p>
      )}
      {health.isError && <p className="text-sm text-destructive">{t('app.serverDown')}</p>}
    </main>
  )
}
