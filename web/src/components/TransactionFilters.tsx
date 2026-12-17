import { cn } from 'cn'
import { SlidersHorizontalIcon } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CategoryField } from '@/components/CategoryField'
import { FormSheet, SheetForm } from '@/components/FormSheet'
import { SearchField } from '@/components/SearchField'
import { SelectField } from '@/components/SelectField'
import { Button } from '@/components/ui/button'
import { type Account, accountName, type Person } from '@/lib/accounts'
import type { Category } from '@/lib/categories'
import { type Tag, tagsToOffer } from '@/lib/tags'
import { countFilters, type Filters, KINDS } from '@/lib/transactions'
import { usePhone } from '@/lib/usePhone'

type Props = {
  filters: Filters
  onFilters: (filters: Filters) => void
  accounts: Account[]
  people: Person[]
  categories: Category[]
  recent: number[]
  /** Families without any do not see that they could look for one. */
  tags?: Tag[]
  /** How many payments the filters leave. */
  count: number
  /** A button beside the search. */
  action?: ReactNode
}

/** What a list of payments shows: a search, and the rest beside it, or behind a button on phones. */
export function TransactionFilters({ filters, onFilters, count, action, ...lists }: Props) {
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
        {action}
      </div>
      {phone ? (
        <FormSheet open={open} onClose={() => setOpen(false)} title={t('transactions.filters')}>
          <SheetForm submit={t('transactions.show', { count })} onSubmit={async () => setOpen(false)}>
            {choices}
          </SheetForm>
        </FormSheet>
      ) : (
        <div className={cn('grid gap-2', lists.tags?.length ? 'grid-cols-4' : 'grid-cols-3')}>{choices}</div>
      )}
    </div>
  )
}

type ChoicesProps = Omit<Props, 'onFilters' | 'count' | 'action'> & { compact: boolean; onChange: (next: Filters) => void }

function Choices({ filters, onChange, accounts, people, categories, recent, tags = [], compact }: ChoicesProps) {
  const { t, i18n } = useTranslation()
  return (
    <>
      <SelectField
        compact={compact}
        label={t('transactions.kind')}
        options={(['all', ...KINDS] as const).map((value) => ({ value, label: t(`transactions.kinds.${value}`) }))}
        value={filters.kind ?? 'all'}
        onValueChange={(value) => onChange({ kind: value === 'all' ? undefined : value })}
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
      {tags.length > 0 && (
        <SelectField
          compact={compact}
          label={t('tags.one')}
          options={[
            { value: 0, label: t('tags.all') },
            ...tagsToOffer(tags, '', tags.map((tag) => tag.id), i18n.language).map((tag) => ({ value: tag.id, label: tag.name })),
          ]}
          value={filters.tag ?? 0}
          onValueChange={(value) => onChange({ tag: value || undefined })}
        />
      )}
    </>
  )
}
