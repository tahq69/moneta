import { useTranslation } from 'react-i18next'

import { LimitBar } from '@/components/LimitBar'
import { ListRow } from '@/components/ListRow'
import { PersonMark } from '@/components/Mark'
import type { Person } from '@/lib/accounts'
import { formatMoney } from '@/lib/format'
import { jointParts, savingsParts, type TaxLimits, type TaxPerson } from '@/lib/tax'

type Props = {
  taxes: TaxPerson[]
  people: Person[]
  limits: TaxLimits
  chosen?: number
  /** Pressing the chosen one again gives undefined. */
  onChoose: (person?: number) => void
}

/** For each person: how much of the limits is used, and what is left for later years. A press shows only theirs. */
export function TaxPeople({ taxes, people, limits, chosen, onChoose }: Props) {
  const { t, i18n } = useTranslation()
  const money = (cents: number) => formatMoney(cents, i18n.language)
  return (
    <ul aria-label={t('tax.people')} className="flex w-full max-w-md flex-col gap-1 px-3 [&_button]:items-start">
      {taxes.map((tax) => {
        const person = people.find((p) => p.id === tax.person)
        if (!person) return null
        return (
          <li key={person.id}>
            <ListRow
              mark={<PersonMark person={person} />}
              title={
                <span className="flex flex-wrap justify-between gap-x-4">
                  {person.name}
                  <span className="tabular-nums">{money(tax.joint + tax.savings)}</span>
                </span>
              }
              detail={
                <>
                  {(tax.joint > 0 || tax.savings === 0) && (
                    <span className="mt-1 block">
                      {t('tax.joint', { amount: money(tax.joint), limit: money(limits.joint) })}
                      <span className="mt-1 block">
                        <LimitBar parts={jointParts(tax)} limit={limits.joint} />
                      </span>
                    </span>
                  )}
                  {tax.next > 0 && <span className="mt-1 block">{t('tax.next', { amount: money(tax.next) })}</span>}
                  {tax.savings > 0 && (
                    <span className="mt-2 block">
                      {t('tax.savings', { amount: money(tax.savings), limit: money(limits.savings) })}
                      <span className="mt-1 block">
                        <LimitBar parts={savingsParts(tax)} limit={limits.savings} />
                      </span>
                    </span>
                  )}
                  {!person.username && <span className="mt-1 block">{t('tax.child', { name: person.name })}</span>}
                </>
              }
              pressed={chosen === person.id}
              onClick={() => onChoose(chosen === person.id ? undefined : person.id)}
            />
          </li>
        )
      })}
    </ul>
  )
}
