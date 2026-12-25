import { type FormEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useChangePassword, useSession, useUpdateProfile } from '@/api/session'
import { FormError } from '@/components/FormError'
import { LookSection } from '@/components/LookSection'
import { PanelSection } from '@/components/PanelSection'
import { SubmitButton } from '@/components/SubmitButton'
import { TextField } from '@/components/TextField'
import { FieldGroup } from '@/components/ui/field'

export function ProfilePage() {
  return (
    <>
      <NameForm />
      <PasswordForm />
      <LookSection />
    </>
  )
}

function NameForm() {
  const { t } = useTranslation()
  const session = useSession()
  const updateProfile = useUpdateProfile()
  const [displayName, setDisplayName] = useState(session.data?.user?.displayName ?? '')

  function submit(e: FormEvent) {
    e.preventDefault()
    updateProfile.mutate({ displayName }, { onSuccess: () => toast.success(t('profile.saved')) })
  }

  return (
    <PanelSection title={t('settings.profile')} description={t('profile.description')}>
      <form onSubmit={submit} className="max-w-md">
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
    </PanelSection>
  )
}

function PasswordForm() {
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
    <PanelSection title={t('password.title')} description={t('password.description')}>
      <form onSubmit={submit} className="max-w-md">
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
    </PanelSection>
  )
}
