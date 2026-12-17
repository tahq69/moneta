import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { FormSheet } from '@/components/FormSheet'
import { ListRow } from '@/components/ListRow'
import { CategoryMark, PersonMark } from '@/components/Mark'
import { Message } from '@/components/Message'
import { type Account, accountName, type Person } from '@/lib/accounts'
import { walletsOf } from '@/lib/cash'
import type { CategoryView } from '@/lib/categories'
import { formatDate, formatMoney } from '@/lib/format'
import { paymentName, type Transaction } from '@/lib/transactions'

type Props = {
  /** Those that still wait for an answer. */
  withdrawals: Transaction[]
  accounts: Account[]
  people: Person[]
  /** The category they have now, and keep when nobody follows the cash. */
  categoryOf: (id?: number) => CategoryView | undefined
  /** Without a wallet it stays as it is, and Moneta does not ask again. */
  onAnswer: (withdrawal: Transaction, wallet?: number) => Promise<unknown>
}

/** Cash that was taken out, when it is not clear who has it now. One press answers. */
export function WithdrawalsSheet({ open, onClose, withdrawals, ...props }: Props & { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <FormSheet open={open} onClose={onClose} title={t('cash.whoseTitle')}>
      <div className="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto px-5 pt-1 pb-8 md:px-7">
        {withdrawals.length === 0 ? (
          <Message tone="positive" title={t('transfers.checksDone')}>
            {t('cash.whoseDone')}
          </Message>
        ) : (
          <>
            <p className="text-pretty text-muted-foreground">{t('cash.whoseText')}</p>
            {withdrawals.map((withdrawal) => (
              <Withdrawal key={withdrawal.id} withdrawal={withdrawal} {...props} />
            ))}
          </>
        )}
      </div>
    </FormSheet>
  )
}

function Withdrawal({ withdrawal, accounts, people, categoryOf, onAnswer }: Omit<Props, 'withdrawals'> & { withdrawal: Transaction }) {
  const { t, i18n } = useTranslation()
  const [pending, setPending] = useState(false)
  const amount = formatMoney(Math.abs(withdrawal.amount), i18n.language)
  const name = paymentName(withdrawal, t)
  const account = accounts.find((a) => a.id === withdrawal.account)
  const category = categoryOf(withdrawal.category)

  async function answer(wallet?: number) {
    if (pending) return
    setPending(true)
    await onAnswer(withdrawal, wallet)
    setPending(false)
  }

  return (
    <section aria-label={`${name}, ${amount}`} className="flex flex-col gap-3">
      <div>
        <p className="text-3xl font-light tracking-tight tabular-nums">{amount}</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {[name, formatDate(withdrawal.date, i18n.language), account && accountName(account, people, t)].filter(Boolean).join(' · ')}
        </p>
      </div>
      <ul>
        {walletsOf(accounts, people)
          .filter((wallet) => !wallet.since || wallet.since <= withdrawal.date)
          .map((wallet) => (
            <li key={wallet.id}>
              <ListRow
                mark={<PersonMark person={people.find((p) => p.id === wallet.owner) ?? 'shared'} />}
                title={accountName(wallet, people, t)}
                onClick={() => void answer(wallet.id)}
              />
            </li>
          ))}
        <li>
          <ListRow
            mark={<CategoryMark category={category} />}
            title={t('cash.notFollowed')}
            detail={t('cash.notFollowedHint', { category: category?.path ?? t('transactions.noCategory') })}
            onClick={() => void answer()}
          />
        </li>
      </ul>
    </section>
  )
}
