import { PlusIcon, ScaleIcon, XIcon } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/ConfirmDialog'
import { DateField } from '@/components/DateField'
import { FormSheet, SheetForm } from '@/components/FormSheet'
import { AccountIcon, Mark } from '@/components/Mark'
import { MoneyField } from '@/components/MoneyField'
import { SelectField } from '@/components/SelectField'
import { TextField } from '@/components/TextField'
import { Button } from '@/components/ui/button'
import {
  type Account,
  ACCOUNT_TYPES,
  type AccountType,
  type AccountFields,
  accountName,
  BANKS,
  type KnownName,
  type Person,
  personColor,
} from '@/lib/accounts'
import { formatDate, formatMoney, localDay } from '@/lib/format'

const OTHER = 'other' // the choice in the list of banks, never the name of a bank

type Props = {
  people: Person[]
  /** All accounts of the household: names must differ. */
  accounts: Account[]
  /** The account to change. Without it the sheet makes a new one. */
  account?: Account
  /** The bank to begin with, when a new account comes from a statement. */
  bank?: string
  /** The kind of account to begin with. */
  type?: AccountType
  /** "2026-11-30". Without it: the day on this device. */
  today?: string
  onSave: (fields: AccountFields) => Promise<unknown>
  onArchive?: (account: Account) => void
  onDelete?: (account: Account) => void
  /** Moneta no longer takes this text for the account. */
  onForget?: (account: Account, name: KnownName) => void
  /** For cash: writes down a payment. */
  onPay?: (account: Account) => void
  /** For cash: says how much there really is. */
  onCount?: (account: Account) => void
  /** Asks about the tax refund. Off until Moneta builds the report (M12, release 1.1). */
  taxRefund?: boolean
}

/** Makes or changes an account. Its name is put together from the choices and shown while they change. */
export function AccountSheet({ open, onClose, ...form }: Props & { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <FormSheet open={open} onClose={onClose} title={t(form.account ? 'accounts.editTitle' : 'accounts.newTitle')}>
      <AccountForm {...form} />
    </FormSheet>
  )
}

/** What Moneta learned to recognize the account by. A wrong one sends statements and transfers to the wrong place. */
function KnownNames({ names, onForget }: { names: KnownName[]; onForget: (name: KnownName) => void }) {
  const { t } = useTranslation()
  const id = useId()
  return (
    <section aria-labelledby={id} className="mb-8">
      <h3 id={id} className="font-medium">
        {t('accounts.knownAs')}
      </h3>
      <p className="mt-1 text-sm text-pretty text-muted-foreground">{t('accounts.knownAsHint')}</p>
      <ul className="mt-2">
        {names.map((name) => (
          <li key={name.id} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 py-1.5 wrap-anywhere">
              {name.text}
              <span className="block text-sm text-muted-foreground">{t(`accounts.knownFrom.${name.from}`)}</span>
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="-mr-2"
              aria-label={t('accounts.forget', { name: name.text })}
              onClick={() => onForget(name)}
            >
              <XIcon aria-hidden />
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function AccountForm(props: Props) {
  const { people, accounts, account, bank: suggested, type: begin = 'checking' } = props
  const { onSave, onArchive, onDelete, onForget, onPay, onCount, taxRefund } = props
  const { t, i18n } = useTranslation()
  const [now] = useState(() => localDay(new Date().toISOString()))
  const today = props.today ?? now
  const [owner, setOwner] = useState(account?.owner ?? people.find((p) => p.you)?.id ?? 'shared')
  const [type, setType] = useState(account?.type ?? begin)
  const [bank, setBank] = useState(account?.bank || suggested)
  const [otherBank, setOtherBank] = useState('')
  const [label, setLabel] = useState(account?.label ?? '')
  // A loan is typed as the amount owed, without a minus.
  const [amount, setAmount] = useState<number | undefined>(
    account?.type === 'loan' ? -account.openingBalance : (account?.openingBalance ?? 0),
  )
  const [tax, setTax] = useState<NonNullable<AccountFields['tax']> | 'none'>(account?.tax ?? 'none')
  const [since, setSince] = useState(account?.since ?? today)
  const [tried, setTried] = useState(false)

  const banks = [...new Set([...BANKS, ...accounts.map((a) => a.bank).filter(Boolean)])]
  const bankName = type === 'cash' ? '' : ((bank === OTHER ? otherBank : bank) ?? '').trim()
  const fields = { owner, type, bank: bankName, label: label.trim() }
  const name = accountName(fields, people, t)
  const taken = accounts.some((a) => {
    return a.id !== account?.id && accountName(a, people, t).toLowerCase() === name.toLowerCase()
  })
  const isLoan = type === 'loan'
  const isCash = type === 'cash'

  async function save() {
    setTried(true)
    if (taken || amount === undefined || (!isCash && !bankName)) return
    await onSave({
      ...fields,
      openingBalance: isLoan && amount ? -amount : amount,
      ...(type === 'investment' && tax !== 'none' && { tax }),
      ...(isCash && { since }),
    })
  }

  return (
    <SheetForm
      onSubmit={save}
      submit={t('common.save')}
      more={
        account &&
        onArchive && (
          <div className="mt-8">
            {onForget && !!account.knownAs?.length && (
              <KnownNames names={account.knownAs} onForget={(name) => onForget(account, name)} />
            )}
            <p className="text-sm text-muted-foreground">{t('accounts.archiveHint')}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button type="button" variant="secondary" onClick={() => onArchive(account)}>
                {t(account.archived ? 'accounts.restore' : 'accounts.archive')}
              </Button>
              {onDelete && !account.hasPayments && (
                <ConfirmDialog
                  title={t('accounts.deleteTitle', { name: accountName(account, people, t) })}
                  text={t('accounts.deleteText')}
                  action={t('accounts.delete')}
                  onConfirm={() => onDelete(account)}
                >
                  <Button type="button" variant="destructive">
                    {t('accounts.delete')}
                  </Button>
                </ConfirmDialog>
              )}
            </div>
          </div>
        )
      }
    >
      <p aria-live="polite" className="flex min-h-14 items-center gap-4 text-lg font-medium">
        <Mark color={owner === 'shared' ? undefined : personColor(owner)}>
          <AccountIcon type={type} />
        </Mark>
        <span className="min-w-0 wrap-break-word">{name}</span>
      </p>
      {account?.type === 'cash' && !account.archived && onPay && (
        <div>
          <p className="text-muted-foreground">{t('cash.expected')}</p>
          <p className="text-4xl font-light tracking-tight tabular-nums">{formatMoney(account.balance, i18n.language)}</p>
          {account.counted && (
            <p className="mt-2 text-sm text-muted-foreground">
              {t('cash.countedOn', { date: formatDate(account.counted.date, i18n.language) })}
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button type="button" onClick={() => onPay(account)}>
              <PlusIcon aria-hidden />
              {t('cash.one')}
            </Button>
            {onCount && (
              <Button type="button" variant="secondary" onClick={() => onCount(account)}>
                <ScaleIcon aria-hidden />
                {t('cash.count')}
              </Button>
            )}
          </div>
        </div>
      )}
      <SelectField
        label={t('accounts.owner')}
        options={[
          ...people.map((p) => ({ value: p.id as number | 'shared', label: p.name })),
          { value: 'shared', label: t('accounts.shared') },
        ]}
        value={owner}
        onValueChange={setOwner}
      />
      <SelectField
        label={t('accounts.type')}
        hint={isCash ? t('cash.accountHint') : undefined}
        options={ACCOUNT_TYPES.map((value) => ({
          value,
          label: t(`accounts.types.${value}`),
          icon: <AccountIcon type={value} />,
        }))}
        value={type}
        onValueChange={setType}
      />
      {!isCash && (
        <SelectField
          label={t('accounts.bank')}
          placeholder={t('accounts.bankChoose')}
          error={tried && !bank ? t('accounts.bankChoose') : undefined}
          options={[...banks.map((b) => ({ value: b, label: b })), { value: OTHER, label: t('accounts.bankOther') }]}
          value={bank}
          onValueChange={setBank}
        />
      )}
      {!isCash && bank === OTHER && (
        <TextField label={t('accounts.bankName')} maxLength={40} value={otherBank} onValueChange={setOtherBank} />
      )}
      {taxRefund && type === 'investment' && (
        <SelectField
          label={t('tax.title')}
          hint={t(tax === 'none' ? 'tax.accountHint' : `tax.hints.${tax}`)}
          options={(['none', 'pension', 'life'] as const).map((value) => ({
            value,
            label: t(value === 'none' ? 'tax.none' : `tax.kinds.${value}`),
          }))}
          value={tax}
          onValueChange={setTax}
        />
      )}
      <TextField
        label={t(taken ? 'accounts.label' : 'accounts.labelOptional')}
        hint={t('accounts.labelHint')}
        error={taken ? t('accounts.taken', { name }) : undefined}
        required={false}
        maxLength={30}
        autoComplete="off"
        value={label}
        onValueChange={setLabel}
      />
      <MoneyField
        label={t(isLoan ? 'accounts.openingDebt' : isCash ? 'cash.start' : 'accounts.openingBalance')}
        hint={t(isLoan ? 'accounts.openingDebtHint' : isCash ? 'cash.startHint' : 'accounts.openingBalanceHint')}
        value={amount}
        onValueChange={setAmount}
      />
      {isCash && (
        <DateField label={t('cash.since')} hint={t('cash.sinceText')} last={today} value={since} onValueChange={setSince} />
      )}
    </SheetForm>
  )
}
