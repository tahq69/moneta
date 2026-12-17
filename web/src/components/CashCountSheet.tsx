import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CategoryField } from '@/components/CategoryField'
import { FormSheet, SheetForm } from '@/components/FormSheet'
import { Message } from '@/components/Message'
import { MoneyField } from '@/components/MoneyField'
import { RadioList } from '@/components/RadioList'
import { WalletField } from '@/components/WalletField'
import { type Account, accountName, type Person } from '@/lib/accounts'
import { type CashCount, type CashTools, walletsOf } from '@/lib/cash'
import type { Category } from '@/lib/categories'
import { formatMoney } from '@/lib/format'

type Props = {
  accounts: Account[]
  people: Person[]
  categories: Category[]
  recent: number[]
  today: string
  /** The wallet to begin with. Without it: the own one. */
  wallet?: number
  notRecorded: CashTools['notRecorded']
  onSave: (count: CashCount) => Promise<unknown>
}

/** People say how much cash there really is. What Moneta did not know of becomes one line, so nothing has to be remembered. */
export function CashCountSheet({ open, onClose, ...form }: Props & { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <FormSheet open={open} onClose={onClose} title={t('cash.count')}>
      <CashCountForm {...form} />
    </FormSheet>
  )
}

function CashCountForm({ accounts, people, categories, recent, today, wallet, notRecorded, onSave }: Props) {
  const { t, i18n } = useTranslation()
  const wallets = walletsOf(accounts, people)
  const [chosen, setChosen] = useState(wallet ?? wallets[0]?.id)
  /** "none": nothing was typed yet, which is not the same as an empty wallet. */
  const [amount, setAmount] = useState<number | 'none' | undefined>('none')
  const [missing, setMissing] = useState(notRecorded.out)
  const [came, setCame] = useState<'account' | 'got'>('account')
  const [income, setIncome] = useState(notRecorded.in)
  const [tried, setTried] = useState(false)

  const account = accounts.find((a) => a.id === chosen)
  if (!account) return null
  const money = (cents: number) => formatMoney(cents, i18n.language)
  const known = typeof amount === 'number' && amount >= 0
  const difference = known ? amount - account.balance : undefined

  async function save() {
    setTried(true)
    if (!known || !difference) {
      if (known) await onSave({ account: chosen!, date: today, amount })
      return
    }
    const category = difference < 0 ? missing : came === 'got' ? income : undefined
    await onSave({ account: chosen!, date: today, amount, category })
  }

  return (
    <SheetForm onSubmit={save} submit={t('common.save')}>
      {wallets.length > 1 ? (
        <WalletField wallets={wallets} people={people} value={chosen} onValueChange={setChosen} />
      ) : (
        <p className="text-lg">{accountName(account, people, t)}</p>
      )}
      <dl>
        <dt className="text-muted-foreground">{t('cash.expected')}</dt>
        <dd className="text-4xl font-light tracking-tight tabular-nums">{money(account.balance)}</dd>
      </dl>
      <MoneyField
        label={t('cash.really')}
        hint={t('cash.reallyHint')}
        digits
        autoFocus
        error={
          (tried && amount === 'none') || (typeof amount === 'number' && amount < 0) ? t('cash.needCount') : undefined
        }
        value={amount === 'none' ? 0 : amount}
        onValueChange={setAmount}
      />
      <div aria-live="polite" className="empty:hidden">
        {difference === 0 && (
          <Message tone="positive" title={t('cash.matches')}>
            {t('cash.matchesHint')}
          </Message>
        )}
        {!!difference && (
          <Message title={t(difference < 0 ? 'cash.missing' : 'cash.extra', { amount: money(Math.abs(difference)) })}>
            {t(difference < 0 ? 'cash.missingHint' : 'cash.extraHint')}
          </Message>
        )}
      </div>
      {!!difference && difference < 0 && (
        <CategoryField
          label={t('cash.spentOn')}
          placeholder={t('transactions.chooseCategory')}
          categories={categories}
          recent={recent}
          first="spending"
          about={`${t('cash.counting')} · ${money(-difference)}`}
          value={missing}
          onValueChange={(value) => typeof value === 'number' && setMissing(value)}
        />
      )}
      {!!difference && difference > 0 && (
        <RadioList
          label={t('cash.cameFrom')}
          options={[
            { value: 'account' as const, title: t('cash.fromAccount'), detail: t('cash.fromAccountHint') },
            { value: 'got' as const, title: t('cash.fromOthers'), detail: t('cash.fromOthersHint') },
          ]}
          value={came}
          onValueChange={setCame}
        />
      )}
      {!!difference && difference > 0 && came === 'got' && (
        <CategoryField
          label={t('transactions.category')}
          placeholder={t('transactions.chooseCategory')}
          categories={categories}
          recent={recent}
          first="income"
          about={`${t('cash.counting')} · ${money(difference)}`}
          value={income}
          onValueChange={(value) => typeof value === 'number' && setIncome(value)}
        />
      )}
    </SheetForm>
  )
}
