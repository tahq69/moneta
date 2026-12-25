import { cn } from 'cn'
import { ChevronDownIcon, SlidersHorizontalIcon } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CategoryField } from '@/components/CategoryField'
import { FormSheet, SheetForm } from '@/components/FormSheet'
import { MoneyField } from '@/components/MoneyField'
import { SearchField } from '@/components/SearchField'
import { SelectField, SelectManyField } from '@/components/SelectField'
import { TagChip } from '@/components/TagChip'
import { Button } from '@/components/ui/button'
import { type Account, accountName, type Person } from '@/lib/accounts'
import { type Category, useCategories } from '@/lib/categories'
import { formatMoney } from '@/lib/format'
import { type Tag, tagsToOffer } from '@/lib/tags'
import { countFilters, type Filters, KINDS } from '@/lib/transactions'
import { usePhone } from '@/lib/usePhone'

const PAUSE = 300 // ms without a key before the list follows, as in the search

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
        <FilterRow chips={<Chosen filters={filters} {...lists} />}>
          <div className={cn('grid gap-2', lists.tags?.length ? 'grid-cols-4' : 'grid-cols-3')}>{choices}</div>
        </FilterRow>
      )}
    </div>
  )
}

/** All filters in one row that opens. Closed, it says which are on. */
function FilterRow({ chips, children }: { chips: ReactNode; children: ReactNode }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  return (
    <div className="rounded-lg border border-input">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex min-h-11 w-full items-center gap-3 rounded-lg px-4 py-2 text-left text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span className="font-medium">{t('transactions.filters')}</span>
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1">{!open && chips}</span>
        <ChevronDownIcon aria-hidden className={cn('size-4 transition-transform motion-reduce:transition-none', open && 'rotate-180')} />
      </button>
      {open && <div className="px-2 pb-2">{children}</div>}
    </div>
  )
}

type ListsProps = Pick<Props, 'filters' | 'accounts' | 'people' | 'categories' | 'tags'>

/** The filters that are on, a tag for each. */
function Chosen({ filters, accounts, people, categories, tags = [] }: ListsProps) {
  const { t, i18n } = useTranslation()
  const views = useCategories(categories)
  const money = (cents: number) => formatMoney(cents, i18n.language)
  const { kind, category, amountFrom, amountTo } = filters
  const chosen = accounts.filter((a) => filters.account?.includes(a.id))
  const account =
    chosen.length > 1 ? t('transactions.accountCount', { count: chosen.length }) : chosen[0] && accountName(chosen[0], people, t)
  const tag = tags.find((x) => x.id === filters.tag)
  const amount =
    amountFrom && amountTo
      ? `${money(amountFrom)} – ${money(amountTo)}`
      : amountFrom
        ? t('transactions.fromAmount', { amount: money(amountFrom) })
        : amountTo && t('transactions.upToAmount', { amount: money(amountTo) })
  const texts = [
    kind && t(`transactions.kinds.${kind}`),
    account,
    category === 'none' ? t('transactions.noCategory') : category && views.get(category)?.path,
    amount,
  ].filter(Boolean)

  return (
    <>
      {texts.map((text) => (
        <span key={text} className="rounded-full bg-muted px-2.5 py-0.5 text-xs">
          {text}
        </span>
      ))}
      {tag && <TagChip tag={tag} />}
    </>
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
      <SelectManyField
        compact={compact}
        label={t('transactions.account')}
        placeholder={t('transactions.allAccounts')}
        several={(count) => t('transactions.accountCount', { count })}
        options={accounts.map((account) => ({ value: account.id, label: accountName(account, people, t) }))}
        value={filters.account ?? []}
        onValueChange={(account) => onChange({ account: account.length ? account : undefined })}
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
      {/* A row of their own, side by side also in the sheet of a phone. */}
      <div className={cn('grid grid-cols-2 items-start gap-2', compact && 'col-span-2')}>
        <AmountFilter
          compact={compact}
          label={t('transactions.amountFrom')}
          value={filters.amountFrom}
          onValueChange={(amountFrom) => onChange({ amountFrom })}
        />
        <AmountFilter
          compact={compact}
          label={t('transactions.amountTo')}
          error={filters.amountTo && filters.amountTo < (filters.amountFrom ?? 0) ? t('transactions.amountOrder') : undefined}
          value={filters.amountTo}
          onValueChange={(amountTo) => onChange({ amountTo })}
        />
      </div>
    </>
  )
}

type AmountProps = {
  compact: boolean
  label: string
  error?: string
  value?: number
  onValueChange: (cents?: number) => void
}

/** One end of the amounts. Like the search, the list follows when people stop typing. */
function AmountFilter({ compact, label, error, value, onValueChange }: AmountProps) {
  // Typed: what the field says (0: nothing, undefined: not an amount). Told: what the list was last asked for.
  const [typed, setTyped] = useState<number | undefined>(value ?? 0)
  const [told, setTold] = useState(value)
  const [seen, setSeen] = useState(value)
  const [time, setTime] = useState(0)
  const tell = useRef(onValueChange)
  useEffect(() => {
    tell.current = onValueChange
  })

  // Changed from outside, such as by "Show everything": the field starts afresh.
  if (value !== seen) {
    setSeen(value)
    if (value !== told) {
      setTold(value)
      setTyped(value ?? 0)
      setTime(time + 1)
    }
  }

  // Only the size counts, so a minus is not needed.
  const next = typed === undefined ? told : Math.abs(typed) || undefined
  const apply = () => {
    if (next === told) return
    setTold(next)
    tell.current(next)
  }
  useEffect(() => {
    if (next === told) return
    const timer = setTimeout(() => {
      setTold(next)
      tell.current(next)
    }, PAUSE)
    return () => clearTimeout(timer)
  }, [next, told])

  return (
    // At once on Enter or when leaving: the sheet of a phone may close before the pause is over.
    <div onBlur={apply} onKeyDown={(e) => e.key === 'Enter' && apply()}>
      <MoneyField key={time} digits compact={compact} placeholder={compact ? label : undefined} label={label} error={error} value={typed} onValueChange={setTyped} />
    </div>
  )
}
