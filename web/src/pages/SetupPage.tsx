import { type FormEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useSetUp } from '@/api/session'
import { AuthCard } from '@/components/AuthCard'
import { FormError } from '@/components/FormError'
import { SubmitButton } from '@/components/SubmitButton'
import { TextField } from '@/components/TextField'
import { FieldGroup } from '@/components/ui/field'
import type { Language } from '@/lib/i18n'

// The minimal first run: language and the first user. M1 grows it into the full
// wizard (docs/spec.md §3.1).
export function SetupPage() {
  const { t, i18n } = useTranslation()
  const setUp = useSetUp()
  const [householdName, setHouseholdName] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [repeated, setRepeated] = useState('')
  const [mismatch, setMismatch] = useState(false)

  function submit(e: FormEvent) {
    e.preventDefault()
    setMismatch(password !== repeated)
    if (password !== repeated) return
    setUp.mutate({ language: i18n.language as Language, householdName, displayName, username, password })
  }

  return (
    <AuthCard title={t('setup.title')} description={t('setup.intro')}>
      <form onSubmit={submit}>
        <FieldGroup>
          <TextField
            label={t('setup.householdName')}
            hint={t('setup.householdHint')}
            value={householdName}
            onValueChange={setHouseholdName}
            autoFocus
          />
          <TextField
            label={t('setup.displayName')}
            value={displayName}
            onValueChange={setDisplayName}
            autoComplete="name"
          />
          <TextField
            label={t('login.username')}
            hint={t('setup.usernameHint')}
            value={username}
            onValueChange={setUsername}
            autoComplete="username"
            autoCapitalize="none"
          />
          <TextField
            label={t('login.password')}
            hint={t('password.hint')}
            type="password"
            minLength={8}
            maxLength={200}
            value={password}
            onValueChange={setPassword}
            autoComplete="new-password"
          />
          <TextField
            label={t('password.repeat')}
            type="password"
            maxLength={200}
            value={repeated}
            onValueChange={setRepeated}
            autoComplete="new-password"
          />
          <FormError message={mismatch ? t('password.mismatch') : setUp.error?.message} />
          <SubmitButton pending={setUp.isPending}>{t('setup.submit')}</SubmitButton>
        </FieldGroup>
      </form>
    </AuthCard>
  )
}
