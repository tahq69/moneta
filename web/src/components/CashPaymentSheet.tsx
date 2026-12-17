import { ScaleIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CategoryField } from '@/components/CategoryField'
import { DateField } from '@/components/DateField'
import { FormSheet, SheetForm } from '@/components/FormSheet'
import { Message } from '@/components/Message'
import { MoneyField } from '@/components/MoneyField'
import { TextField } from '@/components/TextField'
import { TogglePill } from '@/components/TogglePill'
import { Button } from '@/components/ui/button'
import { WalletField } from '@/components/WalletField'
import type { Account, Person } from '@/lib/accounts'
import { type CashFields, effectOf, walletsOf } from '@/lib/cash'
import type { Category } from '@/lib/categories'
import { addDays } from '@/lib/forecast'
import { formatDate, formatMoney } from '@/lib/format'
import type { Transaction } from '@/lib/transactions'

type Props = {
  accounts: Account[]
  people: Person[]
  categories: Category[]
  recent: number[]
  /** "2026-11-30" */
  today: string
  /** The wallet to begin with. Without it: the own one. */
  wallet?: number
  /** The payment to change. Without it the sheet writes down a new one. */
  payment?: Transaction
  /** `another`: the sheet stays open for the next one. */
  onSave: (fields: CashFields, another: boolean) => Promise<unknown>
  /** Opens the sheet that counts the cash, for what nobody remembers. */
  onCount?: (wallet: number) => void
}

/** Writes down what was paid or received in cash, or changes it. Several payments of a day go one after the other. */
export function CashPaymentSheet({ open, onClose, ...form }: Props & { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  // The next payment is a fresh form; the day, the wallet and the direction stay.
  const [next, setNext] = useState<{ number: number; start?: CashFields }>({ number: 0 })
  return (
    <FormSheet open={open} onClose={onClose} title={t(form.payment ? 'cash.change' : 'cash.one')}>
      <CashPaymentForm
        key={next.number}
        {...form}
        start={next.start}
        onNext={(start) => setNext(({ number }) => ({ number: number + 1, start }))}
      />
    </FormSheet>
  )
}

type FormProps = Props & { start?: CashFields; onNext: (last: CashFields) => void }

function CashPaymentForm({ accounts, people, categories, recent, today, wallet, payment, start, onSave, onNext, onCount }: FormProps) {
  const { t, i18n } = useTranslation()
  const wallets = walletsOf(accounts, people)
  const from = start ?? payment
  const [out, setOut] = useState(from ? from.amount < 0 : true)
  const [amount, setAmount] = useState<number | undefined>(Math.abs(payment?.amount ?? 0))
  const [category, setCategory] = useState(payment?.category)
  const [who, setWho] = useState(payment?.who ?? '')
  const [day, setDay] = useState(from?.date ?? today)
  const [chosen, setChosen] = useState(from?.account ?? wallet ?? wallets[0]?.id)
  const [tried, setTried] = useState(false)

  const account = accounts.find((a) => a.id === chosen)
  const since = account?.since
  // Another wallet may have started later.
  const date = since && day < since ? since : day
  const signed = amount && (out ? -amount : amount)
  const effect = account && signed ? effectOf(account, { date, amount: signed }, payment) : undefined
  const money = (cents: number) => formatMoney(cents, i18n.language)

  function effectInWords() {
    if (!effect || !account) return undefined
    if (effect.kind === 'after') {
      return effect.left < 0 ? t('cash.short', { amount: money(-effect.left) }) : t('cash.left', { amount: money(effect.left) })
    }
    const { date: counted, difference } = account.counted!
    return t(`cash.${effect.kind}Count`, { date: formatDate(counted, i18n.language), amount: money(-difference) })
  }

  async function save(another = false) {
    setTried(true)
    if (!signed || chosen === undefined) return
    const fields = { account: chosen, date, amount: signed, category, who: who.trim() || undefined }
    await onSave(fields, another)
    if (another) onNext(fields)
  }

  return (
    <SheetForm
      onSubmit={() => save()}
      submit={t('common.save')}
      second={payment ? undefined : { label: t('cash.another'), onSubmit: () => save(true) }}
      more={
        !payment &&
        onCount &&
        chosen !== undefined && (
          <Button
            type="button"
            variant="ghost"
            className="mt-4 -ml-4 h-auto min-h-11 whitespace-normal text-left"
            onClick={() => onCount(chosen)}
          >
            <ScaleIcon aria-hidden />
            {t('cash.forgot')}
          </Button>
        )
      }
    >
      {/* Here and not in a toast, which would lie over the buttons that are needed next. */}
      {start && (
        <div role="status">
          <Message
            tone="positive"
            title={t('cash.saved', { name: start.who ?? t(start.amount > 0 ? 'cash.received' : 'cash.nameless'), amount: money(Math.abs(start.amount)) })}
          />
        </div>
      )}
      <div role="group" aria-label={t('cash.direction')} className="flex gap-2">
        {[true, false].map((value) => (
          <TogglePill
            key={String(value)}
            pressed={out === value}
            onClick={() => {
              if (out === value) return
              setOut(value)
              setCategory(undefined) // it belongs to the other direction
            }}
          >
            {t(value ? 'cash.paid' : 'cash.got')}
          </TogglePill>
        ))}
      </div>
      <MoneyField
        label={t('cash.amount')}
        digits
        autoFocus={!payment}
        error={tried && !amount ? t('cash.needAmount') : undefined}
        value={amount}
        onValueChange={(cents) => setAmount(cents && Math.abs(cents))}
      />
      <CategoryField
        label={t('transactions.category')}
        placeholder={t('transactions.chooseCategory')}
        categories={categories}
        recent={recent}
        first={out ? 'spending' : 'income'}
        about={amount ? `${who.trim() || t(out ? 'cash.nameless' : 'cash.received')} · ${money(amount)}` : undefined}
        value={category}
        onValueChange={(value) => typeof value === 'number' && setCategory(value)}
      />
      <TextField
        label={t(out ? 'cash.where' : 'cash.whom')}
        placeholder={t(out ? 'cash.whereExample' : 'cash.whomExample')}
        required={false}
        maxLength={60}
        autoComplete="off"
        value={who}
        onValueChange={setWho}
      />
      <DateField
        label={t('transactions.facts.date')}
        // Only while people may still look for an earlier day.
        hint={since && since > addDays(today, -31) ? t('cash.sinceHint', { date: formatDate(since, i18n.language) }) : undefined}
        first={since}
        last={today}
        value={date}
        onValueChange={setDay}
      />
      {wallets.length > 1 && <WalletField wallets={wallets} people={people} value={chosen} onValueChange={setChosen} />}
      <p aria-live="polite" className="text-sm text-pretty text-muted-foreground empty:hidden">
        {effectInWords()}
      </p>
    </SheetForm>
  )
}
