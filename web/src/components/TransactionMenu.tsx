import { ArrowLeftRightIcon, EllipsisIcon, ListChecksIcon, SparklesIcon, StickyNoteIcon, Undo2Icon, UnlinkIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { Transaction } from '@/lib/transactions'

/** What can be done with a payment besides choosing its category. Debts and series join in M6 and M7. */
export type TransactionActions = {
  onMakeRule: (transaction: Transaction) => void
  onOpenRule: (rule: number) => void
  /** Takes the choice made by hand back. */
  onRelease: (transaction: Transaction) => void
  /** Says that it only moved money to another own account, or changes which one. */
  onTransfer: (transaction: Transaction) => void
  onNotTransfer: (transaction: Transaction) => void
}

type Props = TransactionActions & { transaction: Transaction; name: string; onOpen: () => void }

/** The "…" of a row. On phones the same actions are in the sheet of the payment. */
export function TransactionMenu({ transaction, name, onOpen, ...actions }: Props) {
  const { t } = useTranslation()
  const { onMakeRule, onOpenRule, onRelease, onTransfer, onNotTransfer } = actions
  const { by, transfer } = transaction
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t('transactions.more', { name })} className="relative">
          <EllipsisIcon aria-hidden className="size-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" collisionPadding={16} className="w-72">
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
        <DropdownMenuItem onSelect={() => onTransfer(transaction)}>
          <ArrowLeftRightIcon />
          {t(transfer ? 'transfers.change' : 'transfers.title')}
        </DropdownMenuItem>
        {transfer && (
          <DropdownMenuItem onSelect={() => onNotTransfer(transaction)}>
            <UnlinkIcon />
            {t('transfers.remove')}
          </DropdownMenuItem>
        )}
        {by?.source === 'manual' && !transfer && (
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
