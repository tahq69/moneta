import { PlusIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ListRow } from '@/components/ListRow'
import { PersonMark } from '@/components/Mark'
import { PersonSheet } from '@/components/PersonSheet'
import { Button } from '@/components/ui/button'
import type { Person, PersonFields } from '@/lib/accounts'

type Props = {
  people: Person[]
  /** Without a person it is a new one. */
  onSave: (fields: PersonFields, person?: Person) => Promise<unknown>
  onRemove: (person: Person) => Promise<unknown> | void
  /** The line of the logged-in person does nothing (the wizard asks about them in another step). */
  lockYou?: boolean
}

/** The people of the household, and the sheet that adds and changes them. */
export function PeopleEditor({ people, onSave, onRemove, lockYou }: Props) {
  const { t } = useTranslation()
  // The person stays while the sheet slides out.
  const [sheet, setSheet] = useState<{ open: boolean; person?: Person }>({ open: false })
  const close = () => setSheet((s) => ({ ...s, open: false }))

  function login(person: Person) {
    if (!person.username) return t('people.noLogin')
    return person.active ? t('people.login', { username: person.username }) : t('people.loginOff')
  }

  return (
    <>
      <ul>
        {people.map((person) => (
          <li key={person.id}>
            <ListRow
              mark={<PersonMark person={person} />}
              title={person.you ? `${person.name} (${t('people.you')})` : person.name}
              detail={login(person)}
              end={
                !!person.accounts && (
                  <span className="text-sm text-muted-foreground">
                    {t('people.accounts', { count: person.accounts })}
                  </span>
                )
              }
              onClick={lockYou && person.you ? undefined : () => setSheet({ open: true, person })}
            />
          </li>
        ))}
      </ul>
      <Button type="button" variant="secondary" className="mt-4" onClick={() => setSheet({ open: true })}>
        <PlusIcon aria-hidden />
        {t('people.add')}
      </Button>
      <PersonSheet
        open={sheet.open}
        onClose={close}
        people={people}
        person={sheet.person}
        onSave={(fields) => onSave(fields, sheet.person).then(close)}
        onRemove={(person) => {
          close()
          void onRemove(person)
        }}
      />
    </>
  )
}
