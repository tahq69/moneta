import { ChevronDownIcon, LandmarkIcon, PlusIcon } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useAccountActions, useAccounts, usePeople } from '@/api/accounts'
import { useCategoryList } from '@/api/categories'
import { useTransactionActions } from '@/api/transactions'
import { AccountSheet } from '@/components/AccountSheet'
import { Columns } from '@/components/Columns'
import { ListRow } from '@/components/ListRow'
import { LoadFailed } from '@/components/LoadFailed'
import { AccountIcon, Mark, PersonMark } from '@/components/Mark'
import { Panel } from '@/components/Panel'
import { TogglePill } from '@/components/TogglePill'
import { Button } from '@/components/ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'
import { useCash } from '@/components/useCash'
import {
  type Account,
  type AccountFields,
  accountName,
  groupOf,
  type KnownName,
  type Person,
  personColor,
  shortAccountName,
  totals,
} from '@/lib/accounts'
import type { CashTools } from '@/lib/cash'
import { formatMoney } from '@/lib/format'
import { useTint } from '@/lib/useTint'

type Data = { accounts: Account[]; people: Person[] }
type Actions = {
  onSave: (fields: AccountFields, account?: Account) => Promise<unknown>
  onArchive: (account: Account, archived: boolean) => Promise<unknown>
  onDelete: (account: Account) => Promise<unknown>
  onForget?: (account: Account, name: KnownName) => Promise<unknown>
  /** Writing down and counting cash, from the account it is in. Comes with the payments in cash. */
  cash?: CashTools
}
type Props = Actions & {
  /** Undefined while it is being loaded. */
  data?: Data
  error?: string
  onRetry: () => void
}

/** The page of accounts on the server, with payments in cash. */
export function Accounts() {
  const accounts = useAccounts()
  const people = usePeople()
  const categories = useCategoryList()
  const { save, archive, remove, forget } = useAccountActions()
  const { cash } = useTransactionActions(save)
  const failed = accounts.error ?? people.error
  return (
    <AccountsPage
      data={accounts.data && people.data && { accounts: accounts.data, people: people.data }}
      error={failed?.message}
      onRetry={() => void Promise.all([accounts.refetch(), people.refetch()])}
      onSave={save}
      onArchive={archive}
      onDelete={remove}
      onForget={forget}
      cash={categories.data && { ...cash, ...categories.data }}
    />
  )
}

export function AccountsPage({ data, error, onRetry, cash, ...actions }: Props) {
  if (error) return <LoadFailed message={error} onRetry={onRetry} />
  if (!data) return <Loading />
  return cash ? <WithCash tools={cash} {...data} {...actions} /> : <AccountList {...data} {...actions} />
}

type AccountsProps = Data & Omit<Actions, 'cash'> & { cash?: ReturnType<typeof useCash>; today?: string }

function WithCash({ tools, ...props }: Omit<AccountsProps, 'cash' | 'today'> & { tools: CashTools }) {
  const cash = useCash(tools, props.accounts, props.people)
  return <AccountList {...props} cash={cash} today={tools.today} />
}

function AccountList({ accounts, people, onSave, onArchive, onDelete, onForget, cash, today }: AccountsProps) {
  const { t } = useTranslation()
  const [chosen, setChosen] = useState<Account['owner']>()
  // The account stays while the sheet slides out.
  const [sheet, setSheet] = useState<{ open: boolean; account?: Account }>({ open: false })
  const close = () => setSheet((s) => ({ ...s, open: false }))

  const owners = [...people, 'shared' as const]
    .map((person) => ({ person, id: person === 'shared' ? person : person.id }))
    .filter(({ id }) => accounts.some((a) => a.owner === id))
  // The last account of the chosen person may just have gone.
  const only = owners.some(({ id }) => id === chosen) ? chosen : undefined
  const shown = accounts.filter((a) => only === undefined || a.owner === only)
  const archived = shown.filter((a) => a.archived)
  useTint(typeof only === 'number' ? personColor(only) : undefined)

  async function archive(account: Account, value: boolean) {
    const name = accountName(account, people, t)
    try {
      await onArchive(account, value)
      toast.success(t(value ? 'accounts.archivedNow' : 'accounts.restored', { name }), {
        action: value ? { label: t('common.undo'), onClick: () => void archive(account, false) } : undefined,
      })
    } catch (problem) {
      toast.error((problem as Error).message)
    }
  }

  async function remove(account: Account) {
    try {
      await onDelete(account)
      toast.success(t('accounts.deleted', { name: accountName(account, people, t) }))
    } catch (problem) {
      toast.error((problem as Error).message)
    }
  }

  const open = (account: Account) => setSheet({ open: true, account })
  const add = (
    <Button onClick={() => setSheet({ open: true })}>
      <PlusIcon aria-hidden />
      {t('accounts.add')}
    </Button>
  )
  const editor = (
    <>
    <AccountSheet
      today={today}
      open={sheet.open}
      onClose={close}
      people={people}
      accounts={accounts}
      // As it is now: a name can be removed while the sheet is open.
      account={accounts.find((a) => a.id === sheet.account?.id) ?? sheet.account}
      onSave={async (fields) => {
        await onSave(fields, sheet.account)
        close()
        toast.success(t('accounts.saved', { name: accountName(fields, people, t) }))
      }}
      onArchive={(account) => {
        close()
        void archive(account, !account.archived)
      }}
      onDelete={(account) => {
        close()
        void remove(account)
      }}
      onForget={
        onForget &&
        ((account, name) => void onForget(account, name).catch((problem: Error) => toast.error(problem.message)))
      }
      onPay={
        cash &&
        (({ id }) => {
          close()
          cash.pay(id)
        })
      }
      onCount={
        cash?.count &&
        (({ id }) => {
          close()
          cash.count?.(id)
        })
      }
    />
    {cash?.sheets}
    </>
  )

  if (accounts.length === 0) {
    return (
      <>
        <Empty>
          <EmptyHeader>
            <EmptyMedia className="size-24 rounded-full bg-secondary">
              <LandmarkIcon aria-hidden className="size-9" strokeWidth={1.5} />
            </EmptyMedia>
            <EmptyTitle className="text-2xl">{t('accounts.empty')}</EmptyTitle>
            <EmptyDescription className="text-base">{t('accounts.emptyHint')}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>{add}</EmptyContent>
        </Empty>
        {editor}
      </>
    )
  }

  return (
    <Columns
      side={
        <>
          <Totals accounts={shown} />
          {owners.length > 1 && (
            <div role="group" aria-label={t('accounts.whose')} className="flex flex-wrap gap-2">
              <TogglePill pressed={only === undefined} onClick={() => setChosen(undefined)}>
                {t('accounts.everyone')}
              </TogglePill>
              {owners.map(({ person, id }) => (
                <TogglePill key={id} pressed={only === id} onClick={() => setChosen(only === id ? undefined : id)}>
                  {person === 'shared' ? t('accounts.shared') : person.name}
                </TogglePill>
              ))}
            </div>
          )}
          {add}
        </>
      }
    >
      <Panel className="flex flex-col gap-8">
        {owners.map(({ person, id }) => (
          <Group key={id} person={person} accounts={shown.filter((a) => a.owner === id && !a.archived)} onOpen={open} />
        ))}
        {archived.length > 0 && <Archive accounts={archived} people={people} onOpen={open} />}
      </Panel>
      {editor}
    </Columns>
  )
}

function Totals({ accounts }: { accounts: Account[] }) {
  const { t, i18n } = useTranslation()
  const sums = totals(accounts)
  const others = (['savings', 'debt'] as const).filter((group) =>
    accounts.some((a) => !a.archived && groupOf(a.type) === group),
  )

  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-4 tabular-nums">
      <div className="w-full">
        <dt className="text-muted-foreground">{t('accounts.everyday')}</dt>
        <dd className="text-5xl font-light tracking-tight md:text-6xl">{formatMoney(sums.everyday, i18n.language)}</dd>
      </div>
      {others.map((group) => (
        <div key={group}>
          <dt className="text-muted-foreground">{t(`accounts.${group}`)}</dt>
          <dd className="text-xl">{formatMoney(sums[group], i18n.language)}</dd>
        </div>
      ))}
    </dl>
  )
}

type GroupProps = { person: Person | 'shared'; accounts: Account[]; onOpen: (account: Account) => void }

function Group({ person, accounts, onOpen }: GroupProps) {
  const { t } = useTranslation()
  const id = useId()
  if (accounts.length === 0) return null
  return (
    <section aria-labelledby={id}>
      <div className="mb-2 flex items-center gap-4">
        <PersonMark person={person} />
        <h2 id={id} className="text-xl font-medium tracking-tight">
          {person === 'shared' ? t('accounts.shared') : person.name}
        </h2>
      </div>
      <ul>
        {accounts.map((account) => (
          <AccountRow key={account.id} account={account} name={shortAccountName(account, t)} onOpen={onOpen} />
        ))}
      </ul>
    </section>
  )
}

function Archive({ accounts, people, onOpen }: Data & { onOpen: GroupProps['onOpen'] }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  return (
    <section>
      <Button variant="ghost" className="-ml-3" aria-expanded={open} onClick={() => setOpen(!open)}>
        {t('accounts.archived')} ({accounts.length})
        <ChevronDownIcon aria-hidden className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </Button>
      {open && (
        <ul className="mt-2">
          {accounts.map((account) => (
            <AccountRow key={account.id} account={account} name={accountName(account, people, t)} onOpen={onOpen} />
          ))}
        </ul>
      )}
    </section>
  )
}

function AccountRow({ account, name, onOpen }: { account: Account; name: string; onOpen: GroupProps['onOpen'] }) {
  const { i18n } = useTranslation()
  // Everyday money below zero needs attention; a loan is always below zero.
  const overdrawn = account.balance < 0 && groupOf(account.type) === 'everyday'
  return (
    <li>
      <ListRow
        mark={
          <Mark>
            <AccountIcon type={account.type} />
          </Mark>
        }
        title={name}
        end={
          <span className={overdrawn ? 'text-negative' : undefined}>
            {formatMoney(account.balance, i18n.language)}
          </span>
        }
        onClick={() => onOpen(account)}
      />
    </li>
  )
}

function Loading() {
  const { t } = useTranslation()
  return (
    <div role="status" aria-label={t('app.loading')}>
      <Columns
        side={
          <>
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-14 w-64" />
          </>
        }
      >
        <Panel className="flex flex-col gap-6">
          {['w-48', 'w-36', 'w-52', 'w-40'].map((width) => (
            <div key={width} className="flex items-center gap-4">
              <Skeleton className="size-10 rounded-full" />
              <Skeleton className={`h-5 ${width} max-w-[45%]`} />
              <Skeleton className="ml-auto h-5 w-20" />
            </div>
          ))}
        </Panel>
      </Columns>
    </div>
  )
}
