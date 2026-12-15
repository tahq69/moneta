import { type FormEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useChangePassword, useSession, useUpdateProfile } from '@/api/session'
import { FormError } from '@/components/FormError'
import { SubmitButton } from '@/components/SubmitButton'
import { TextField } from '@/components/TextField'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { FieldGroup } from '@/components/ui/field'

export function ProfilePage() {
  return (
    <div className="flex max-w-xl flex-col gap-6">
      <NameCard />
      <PasswordCard />
    </div>
  )
}

function NameCard() {
  const { t } = useTranslation()
  const session = useSession()
  const updateProfile = useUpdateProfile()
  const [displayName, setDisplayName] = useState(session.data?.user?.displayName ?? '')

  function submit(e: FormEvent) {
    e.preventDefault()
    updateProfile.mutate({ displayName }, { onSuccess: () => toast.success(t('profile.saved')) })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('settings.profile')}</CardTitle>
        <CardDescription>{t('profile.description')}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit}>
          <FieldGroup>
            <TextField
              label={t('setup.displayName')}
              value={displayName}
              onValueChange={setDisplayName}
              autoComplete="name"
            />
            <FormError message={updateProfile.error?.message} />
            <SubmitButton pending={updateProfile.isPending} className="self-start">
              {t('profile.save')}
            </SubmitButton>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  )
}

function PasswordCard() {
  const { t } = useTranslation()
  const session = useSession()
  const changePassword = useChangePassword()
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [repeated, setRepeated] = useState('')
  const [mismatch, setMismatch] = useState(false)

  function submit(e: FormEvent) {
    e.preventDefault()
    setMismatch(newPassword !== repeated)
    if (newPassword !== repeated) return
    changePassword.mutate(
      { currentPassword, newPassword },
      {
        onSuccess: () => {
          setCurrentPassword('')
          setNewPassword('')
          setRepeated('')
          toast.success(t('password.changed'))
        },
      },
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('password.title')}</CardTitle>
        <CardDescription>{t('password.description')}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit}>
          {/* Tells password managers whose password this is. */}
          <input type="text" hidden readOnly autoComplete="username" value={session.data?.user?.username ?? ''} />
          <FieldGroup>
            <TextField
              label={t('password.current')}
              type="password"
              maxLength={200}
              value={currentPassword}
              onValueChange={setCurrentPassword}
              autoComplete="current-password"
            />
            <TextField
              label={t('password.new')}
              hint={t('password.hint')}
              type="password"
              minLength={8}
              maxLength={200}
              value={newPassword}
              onValueChange={setNewPassword}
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
            <FormError message={mismatch ? t('password.mismatch') : changePassword.error?.message} />
            <SubmitButton pending={changePassword.isPending} className="self-start">
              {t('password.submit')}
            </SubmitButton>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  )
}
