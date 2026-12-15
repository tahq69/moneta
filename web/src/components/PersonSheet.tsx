import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/ConfirmDialog'
import { FormSheet, SheetForm } from '@/components/FormSheet'
import { SwitchField } from '@/components/SwitchField'
import { TextField } from '@/components/TextField'
import { Button } from '@/components/ui/button'
import type { Person, PersonFields } from '@/lib/accounts'

type Props = {
  /** Everyone in the household: usernames must differ. */
  people: Person[]
  /** The person to change. Without it the sheet adds a new one. */
  person?: Person
  onSave: (fields: PersonFields) => Promise<unknown>
  onRemove: (person: Person) => void
}

/** Adds or changes a person, with or without a login. */
export function PersonSheet({ open, onClose, ...form }: Props & { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <FormSheet open={open} onClose={onClose} title={form.person?.name ?? t('people.newTitle')}>
      <PersonForm {...form} />
    </FormSheet>
  )
}

function PersonForm({ people, person, onSave, onRemove }: Props) {
  const { t } = useTranslation()
  const [name, setName] = useState(person?.name ?? '')
  const [login, setLogin] = useState(person?.active ?? false)
  const [username, setUsername] = useState(person?.username ?? '')
  const [password, setPassword] = useState('')
  const hadLogin = !!person?.username
  const taken =
    login &&
    people.some((p) => p.id !== person?.id && p.username?.toLowerCase() === username.trim().toLowerCase())

  async function save() {
    if (taken) return
    await onSave({ name: name.trim(), login, username: username.trim(), password })
  }

  return (
    <SheetForm
      onSubmit={save}
      submit={t('common.save')}
      more={
        person &&
        !person.you && (
          <div className="mt-8">
            {person.accounts ? (
              <p className="text-sm text-muted-foreground">{t('people.removeBlocked', { name: person.name })}</p>
            ) : (
              <ConfirmDialog
                title={t('people.removeTitle', { name: person.name })}
                text={t('people.removeText')}
                action={t('people.remove')}
                onConfirm={() => onRemove(person)}
              >
                <Button type="button" variant="destructive">
                  {t('people.remove')}
                </Button>
              </ConfirmDialog>
            )}
          </div>
        )
      }
    >
      <TextField
        label={t('people.name')}
        hint={t('people.nameHint')}
        maxLength={40}
        autoFocus={!person}
        autoComplete="off"
        value={name}
        onValueChange={setName}
      />
      <SwitchField
        label={t('people.canLogIn')}
        hint={t(person?.you ? 'people.ownLogin' : 'people.canLogInHint')}
        checked={login}
        onCheckedChange={setLogin}
        disabled={person?.you}
      />
      {login && (
        <TextField
          label={t('login.username')}
          hint={t('people.usernameHint')}
          error={taken ? t('people.usernameTaken') : undefined}
          autoComplete="off"
          autoCapitalize="none"
          pattern="\S+"
          value={username}
          onValueChange={setUsername}
        />
      )}
      {login && person?.you && <p className="text-sm text-muted-foreground">{t('people.ownPassword')}</p>}
      {login && !person?.you && (
        <TextField
          label={t(hadLogin ? 'people.newPassword' : 'login.password')}
          hint={t(hadLogin ? 'people.newPasswordHint' : 'people.firstPasswordHint')}
          type="password"
          required={!hadLogin}
          minLength={8}
          maxLength={200}
          autoComplete="new-password"
          value={password}
          onValueChange={setPassword}
        />
      )}
    </SheetForm>
  )
}
