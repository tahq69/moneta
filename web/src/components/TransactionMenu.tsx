import { EllipsisIcon, ListChecksIcon, SparklesIcon, StickyNoteIcon, Undo2Icon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { Transaction } from '@/lib/transactions'

/** What can be done with a payment besides choosing its category. Transfers, debts and series join in M5–M7. */
export type TransactionActions = {
  onMakeRule: (transaction: Transaction) => void
  onOpenRule: (rule: number) => void
  /** Takes the choice made by hand back. */
  onRelease: (transaction: Transaction) => void
}

type Props = TransactionActions & { transaction: Transaction; name: string; onOpen: () => void }

/** The "…" of a row. On phones the same actions are in the sheet of the payment. */
export function TransactionMenu({ transaction, name, onOpen, onMakeRule, onOpenRule, onRelease }: Props) {
  const { t } = useTranslation()
  const { by } = transaction
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t('transactions.more', { name })} className="relative">
          <EllipsisIcon aria-hidden className="size-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" collisionPadding={16} className="w-64">
        {by?.source === 'rule' ? (
          <DropdownMenuItem onSelect={() => onOpenRule(by.id)}>
            <ListChecksIcon />
            {t('transactions.openRule')}
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onSelect={() => onMakeRule(transaction)}>
            <SparklesIcon />
            {t('transactions.makeRule')}
          </DropdownMenuItem>
        )}
        {by?.source === 'manual' && (
          <DropdownMenuItem onSelect={() => onRelease(transaction)}>
            <Undo2Icon />
            {t('transactions.release')}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={onOpen}>
          <StickyNoteIcon />
          {t(transaction.note ? 'transactions.editNote' : 'transactions.addNote')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
