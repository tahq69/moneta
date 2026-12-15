import { type FormEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useLogIn } from '@/api/session'
import { AuthCard } from '@/components/AuthCard'
import { FormError } from '@/components/FormError'
import { SubmitButton } from '@/components/SubmitButton'
import { TextField } from '@/components/TextField'
import { FieldGroup } from '@/components/ui/field'

export function LoginPage() {
  const { t } = useTranslation()
  const logIn = useLogIn()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')

  function submit(e: FormEvent) {
    e.preventDefault()
    logIn.mutate({ username, password }, { onError: () => setPassword('') })
  }

  return (
    <AuthCard title={t('login.title')} description={t('app.tagline')}>
      <form onSubmit={submit}>
        <FieldGroup>
          <TextField
            label={t('login.username')}
            value={username}
            onValueChange={setUsername}
            autoComplete="username"
            autoCapitalize="none"
            autoFocus
          />
          <TextField
            label={t('login.password')}
            type="password"
            maxLength={200}
            value={password}
            onValueChange={setPassword}
            autoComplete="current-password"
          />
          <FormError message={logIn.error?.message} />
          <SubmitButton pending={logIn.isPending}>{t('login.submit')}</SubmitButton>
        </FieldGroup>
      </form>
    </AuthCard>
  )
}
