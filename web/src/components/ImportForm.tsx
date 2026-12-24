import { PlusIcon, Table2Icon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { AccountSheet } from '@/components/AccountSheet'
import { FormError } from '@/components/FormError'
import { AccountIcon } from '@/components/Mark'
import { Message } from '@/components/Message'
import { SelectField } from '@/components/SelectField'
import { SubmitButton } from '@/components/SubmitButton'
import { Button } from '@/components/ui/button'
import { type Account, type AccountFields, accountName, type Person } from '@/lib/accounts'
import { formatMoney, formatPeriod } from '@/lib/format'
import { countOf, type Reading } from '@/lib/imports'

type Props = {
  reading: Reading
  account?: Account
  accounts: Account[]
  people: Person[]
  /** Another account was chosen: what is new depends on it. */
  onAccount: (account: Account) => Promise<void>
  onSaveAccount: (fields: AccountFields) => Promise<Account>
  /** "The columns are wrong". */
  onColumns: () => void
  onBack: () => void
  onImport: (account: Account) => Promise<void>
}

const ADD = 0 // "add an account" in the list, never the id of one

/** The last look before payments are saved: which account they belong to, and what to know about the statement. */
export function ImportForm(props: Props) {
  const { reading, account, accounts, people, onAccount, onSaveAccount, onColumns, onBack, onImport } = props
  const { t, i18n } = useTranslation()
  const [adding, setAdding] = useState(false)
  const [tried, setTried] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()
  const money = (cents: number) => formatMoney(cents, i18n.language)
  const problems = countOf(reading.lines, 'problem')
  const added = countOf(reading.lines, 'new')
  const fixed = reading.format?.kind === 'fixed'

  async function run(action: () => Promise<void>) {
    setPending(true)
    setError(undefined)
    try {
      await action()
    } catch (problem) {
      setError((problem as Error).message)
    } finally {
      setPending(false)
    }
  }

  const facts = [
    { name: 'period', value: reading.from && reading.to && formatPeriod(reading.from, reading.to, i18n.language) },
    { name: 'opening', value: reading.opening !== undefined && money(reading.opening) },
    { name: 'closing', value: reading.closing !== undefined && money(reading.closing) },
  ].filter((fact) => fact.value)

  return (
    <>
      <form
        className="flex flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault()
          setTried(true)
          if (account) void run(() => onImport(account))
        }}
      >
        <SelectField
          label={t('imports.account')}
          placeholder={t('imports.accountChoose')}
          hint={
            reading.account && reading.account.id === account?.id ? t(`imports.why.${reading.account.why}`) : undefined
          }
          error={tried && !account ? t('imports.accountChoose') : undefined}
          options={[
            ...accounts
              .filter((a) => !a.archived && a.type !== 'cash') // no bank knows about cash
              .map((a) => ({ value: a.id, label: accountName(a, people, t), icon: <AccountIcon type={a.type} /> })),
            { value: ADD, label: t('accounts.add'), icon: <PlusIcon aria-hidden /> },
          ]}
          value={account?.id}
          onValueChange={(id) => {
            const next = accounts.find((a) => a.id === id)
            if (next) void run(() => onAccount(next))
            else setAdding(true)
          }}
        />
        {problems > 0 && (
          <Message tone="warning" title={t('imports.problems', { count: problems })}>
            {t(fixed ? 'imports.problemsFixedHint' : 'imports.problemsHint')}
          </Message>
        )}
        {reading.connected && (
          <Message tone="warning" title={t('imports.connected')}>
            {t('imports.connectedText')}
          </Message>
        )}
        {reading.first && account && reading.opening !== undefined && (
          <Message title={t('imports.firstTitle')}>{t('imports.firstText', { amount: money(reading.opening) })}</Message>
        )}
        <FormError message={error} />
        <div className="flex flex-wrap items-center gap-2">
          {added > 0 && !reading.connected && <SubmitButton pending={pending}>{t('imports.import')}</SubmitButton>}
          <Button type="button" variant={added ? 'ghost' : 'default'} onClick={onBack}>
            {t('file.change')}
          </Button>
        </div>
        {facts.length > 0 && (
          <dl className="flex flex-wrap gap-x-8 gap-y-4 tabular-nums">
            {facts.map(({ name, value }) => (
              <div key={name} className={name === 'period' ? 'w-full' : undefined}>
                <dt className="text-muted-foreground">{t(`imports.${name}`)}</dt>
                <dd className="text-xl">{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {!fixed && (
          <Button type="button" variant="ghost" className="-ml-3 self-start" onClick={onColumns}>
            <Table2Icon aria-hidden />
            {t('imports.fixColumns')}
          </Button>
        )}
      </form>
      <AccountSheet
        open={adding}
        onClose={() => setAdding(false)}
        people={people}
        accounts={accounts}
        bank={reading.format?.bank}
        onSave={async (fields) => {
          const saved = await onSaveAccount(fields)
          setAdding(false)
          await run(() => onAccount(saved))
        }}
      />
    </>
  )
}
