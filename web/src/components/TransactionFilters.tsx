import { SlidersHorizontalIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CategoryField } from '@/components/CategoryField'
import { FormSheet, SheetForm } from '@/components/FormSheet'
import { SearchField } from '@/components/SearchField'
import { SelectField } from '@/components/SelectField'
import { Button } from '@/components/ui/button'
import { type Account, accountName, type Person } from '@/lib/accounts'
import type { Category } from '@/lib/categories'
import { countFilters, DIRECTIONS, type Filters } from '@/lib/transactions'
import { usePhone } from '@/lib/usePhone'

type Props = {
  filters: Filters
  onFilters: (filters: Filters) => void
  accounts: Account[]
  people: Person[]
  categories: Category[]
  recent: number[]
  /** How many payments the filters leave. */
  count: number
}

/** What a list of payments shows: a search, and the rest beside it, or behind a button on phones. */
export function TransactionFilters({ filters, onFilters, count, ...lists }: Props) {
  const { t } = useTranslation()
  const phone = usePhone()
  const [open, setOpen] = useState(false)
  const change = (next: Filters) => onFilters({ ...filters, ...next })
  const behind = countFilters({ ...filters, search: undefined })
  const choices = <Choices filters={filters} onChange={change} compact={!phone} {...lists} />

  return (
    <div role="search" className="flex flex-col gap-3">
      <div className="flex gap-2">
        <SearchField
          label={t('transactions.search')}
          value={filters.search ?? ''}
          onValueChange={(search) => change({ search: search || undefined })}
          className="flex-1"
        />
        {phone && (
          <Button
            variant={behind ? 'default' : 'secondary'}
            size="icon"
            aria-haspopup="dialog"
            aria-label={behind ? t('transactions.filtersOn', { count: behind }) : t('transactions.filters')}
            className="size-11!"
            onClick={() => setOpen(true)}
          >
            <SlidersHorizontalIcon aria-hidden className="size-5" />
          </Button>
        )}
      </div>
      {phone ? (
        <FormSheet open={open} onClose={() => setOpen(false)} title={t('transactions.filters')}>
          <SheetForm submit={t('transactions.show', { count })} onSubmit={async () => setOpen(false)}>
            {choices}
          </SheetForm>
        </FormSheet>
      ) : (
        <div className="grid grid-cols-3 gap-2">{choices}</div>
      )}
    </div>
  )
}

type ChoicesProps = Omit<Props, 'onFilters' | 'count'> & { compact: boolean; onChange: (next: Filters) => void }

function Choices({ filters, onChange, accounts, people, categories, recent, compact }: ChoicesProps) {
  const { t } = useTranslation()
  return (
    <>
      <SelectField
        compact={compact}
        label={t('transactions.direction')}
        options={[
          { value: 'all', label: t('transactions.directions.all') },
          ...DIRECTIONS.map((value) => ({ value, label: t(`transactions.directions.${value}`) })),
        ]}
        value={filters.direction ?? 'all'}
        onValueChange={(value) => onChange({ direction: DIRECTIONS.find((d) => d === value) })}
      />
      <SelectField
        compact={compact}
        label={t('transactions.account')}
        options={[
          { value: 0, label: t('transactions.allAccounts') },
          ...accounts.map((account) => ({ value: account.id, label: accountName(account, people, t) })),
        ]}
        value={filters.account ?? 0}
        onValueChange={(value) => onChange({ account: value || undefined })}
      />
      <CategoryField
        compact={compact}
        label={t('transactions.category')}
        placeholder={t('transactions.allCategories')}
        filter
        categories={categories}
        recent={recent}
        value={filters.category}
        onValueChange={(category) => onChange({ category: category === 'all' ? undefined : category })}
      />
    </>
  )
}
