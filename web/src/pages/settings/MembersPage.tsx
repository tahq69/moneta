import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { usePeople, usePeopleActions } from '@/api/accounts'
import { LoadFailed } from '@/components/LoadFailed'
import { PanelSection } from '@/components/PanelSection'
import { PeopleEditor } from '@/components/PeopleEditor'
import { Skeleton } from '@/components/ui/skeleton'
import type { Person, PersonFields } from '@/lib/accounts'

type Props = {
  /** Undefined while they are being loaded. */
  people?: Person[]
  error?: string
  onRetry: () => void
  onSave: (fields: PersonFields, person?: Person) => Promise<unknown>
  onRemove: (person: Person) => Promise<unknown>
}

/** Settings → Members on the server. */
export function Members() {
  const people = usePeople()
  const { save, remove } = usePeopleActions()
  return (
    <MembersPage
      people={people.data}
      error={people.error?.message}
      onRetry={() => void people.refetch()}
      onSave={save}
      onRemove={remove}
    />
  )
}

export function MembersPage({ people, error, onRetry, onSave, onRemove }: Props) {
  const { t } = useTranslation()

  return (
    <PanelSection title={t('people.title')} description={t('people.description')}>
      {error ? (
        <LoadFailed message={error} onRetry={onRetry} />
      ) : people ? (
        <div className="max-w-xl">
          <PeopleEditor
            people={people}
            onSave={async (fields, person) => {
              await onSave(fields, person)
              toast.success(t('people.saved', { name: fields.name }))
            }}
            onRemove={(person) =>
              onRemove(person).then(
                () => toast.success(t('people.removed', { name: person.name })),
                (problem: Error) => toast.error(problem.message),
              )
            }
          />
        </div>
      ) : (
        <div role="status" aria-label={t('app.loading')} className="flex max-w-xl flex-col gap-4">
          {['w-40', 'w-32', 'w-48'].map((width) => (
            <div key={width} className="flex items-center gap-4">
              <Skeleton className="size-10 rounded-full" />
              <Skeleton className={`h-5 ${width}`} />
            </div>
          ))}
        </div>
      )}
    </PanelSection>
  )
}
