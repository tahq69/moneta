import { cn } from 'cn'
import { ChevronDownIcon, StickyNoteIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { CategoryMark } from '@/components/Mark'
import type { CategoryView } from '@/lib/categories'
import { formatMoney } from '@/lib/format'
import type { Transaction } from '@/lib/transactions'

type Props = {
  transaction: Transaction
  category?: CategoryView
  /** The name of its account, when the list shows more than one. */
  account?: string
  /** Its list of categories is open. */
  choosing?: boolean
  onOpen: () => void
  /** Gets the button, for the list of categories to open at it. */
  onChooseCategory: (button: HTMLElement) => void
}

/**
 * A payment in a list. Pressing it opens the payment, pressing the category changes only that. On phones
 * the category has a line of its own, as wide as a thumb needs.
 */
export function TransactionRow({ transaction, category, account, choosing = false, onOpen, onChooseCategory }: Props) {
  const { t, i18n } = useTranslation()
  const { who, description, amount, fee, note } = transaction
  const name = who || description || t('transactions.noName')
  const details = [who && description, account].filter(Boolean)
  const money = (cents: number) => formatMoney(cents, i18n.language)

  return (
    <li className="relative -mx-3 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 rounded-2xl px-3 py-2 transition-colors hover:bg-accent md:grid-cols-[auto_minmax(0,1fr)_minmax(0,12rem)_6.5rem]">
      <div className="row-span-2 self-start md:row-span-1 md:self-center">
        <CategoryMark category={category} />
      </div>
      {/* On phones the name shares its line with the amount, and the details get the whole next one. */}
      <div className="min-w-0 wrap-break-word max-md:contents">
        {/* The whole row opens the payment: the button is stretched over it, under the category. */}
        <button
          type="button"
          onClick={onOpen}
          className="min-w-0 text-left wrap-anywhere outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-3 focus-visible:after:ring-ring"
        >
          {name}
        </button>
        <div className="col-span-2 col-start-2 row-start-2 min-w-0 text-sm">
          {details.length > 0 && <p className="text-muted-foreground">{details.join(' · ')}</p>}
          {note && (
            <p className="flex items-center gap-1.5">
              <StickyNoteIcon aria-hidden className="size-3.5 shrink-0" />
              <span className="sr-only">{t('transactions.note')}:</span>
              <span className="truncate">{note}</span>
            </p>
          )}
        </div>
      </div>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={choosing}
        onClick={(e) => onChooseCategory(e.currentTarget)}
        className={cn(
          'relative col-span-2 col-start-2 row-start-3 flex min-h-11 items-center gap-2 rounded-xl text-left text-sm leading-snug outline-none transition-colors hover:bg-secondary focus-visible:ring-3 focus-visible:ring-ring aria-expanded:bg-secondary md:col-span-1 md:col-start-3 md:row-start-1 md:px-3 md:py-1.5',
          // What still needs a choice looks like a button; what has one is quiet.
          category ? 'max-md:-mb-1' : 'bg-secondary px-3 font-medium max-md:mt-2',
        )}
      >
        <span className="min-w-0 flex-1 wrap-break-word">{category?.path ?? t('transactions.chooseCategory')}</span>
        <span className="sr-only">{t('transactions.categoryOf', { name })}</span>
        <ChevronDownIcon aria-hidden className="size-4 shrink-0" />
      </button>
      <div className="col-start-3 row-start-1 self-start text-right tabular-nums md:col-start-4 md:self-center">
        <p className={amount > 0 ? 'text-positive' : undefined}>
          {amount > 0 && '+'}
          {money(amount)}
        </p>
        {!!fee && <p className="text-sm text-muted-foreground">{t('imports.fee', { amount: money(fee) })}</p>}
      </div>
    </li>
  )
}
