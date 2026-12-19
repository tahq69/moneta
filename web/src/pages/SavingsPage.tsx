import { useNavigate } from '@tanstack/react-router'
import { ArrowDownIcon, ArrowLeftRightIcon, ArrowUpIcon, PiggyBankIcon } from 'lucide-react'
import { type ReactNode, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useAccounts, usePeople } from '@/api/accounts'
import { useSavings, useSavingsActions } from '@/api/savings'
import { ChainCheck } from '@/components/ChainCheck'
import { Columns } from '@/components/Columns'
import { ListRow } from '@/components/ListRow'
import { LoadFailed } from '@/components/LoadFailed'
import { LongList } from '@/components/LongList'
import { AccountIcon, Mark } from '@/components/Mark'
import { MoveSheet } from '@/components/MoveSheet'
import { Panel } from '@/components/Panel'
import { SavingsChart } from '@/components/SavingsChart'
import { TogglePill } from '@/components/TogglePill'
import { YearPicker } from '@/components/YearPicker'
import { Button } from '@/components/ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'
import { type Account, accountName, groupOf, type Person, personColor } from '@/lib/accounts'
import { formatDate, formatMoney, formatMonth } from '@/lib/format'
import type { Done } from '@/lib/rules'
import {
  type ChainHint,
  monthsOf,
  type Move,
  savingsAccounts,
  type SavingsYear,
  shareSaved,
  type Side,
  sideOf,
  sumsOf,
} from '@/lib/savings'
import type { TransferTarget } from '@/lib/transactions'
import { useTint } from '@/lib/useTint'

type Undoable = Pick<Done, 'undo'>

type Data = { savings: SavingsYear; accounts: Account[]; people: Person[] }
type Actions = {
  onYear: (year: number) => void
  /** One: two transfers were one move of savings through another account. */
  onAnswer: (hint: ChainHint, one: boolean) => Promise<Undoable>
  /** One move is two transfers again. */
  onSplit: (move: Move) => Promise<Undoable>
  onCount: (move: Move, counted: boolean) => Promise<Undoable>
  onOpenPayment: (move: Move) => void
  onOpenAccounts: () => void
}
type Props = Actions & {
  /** Undefined while it is being loaded. */
  data?: Data
  error?: string
  onRetry: () => void
}

/** The page of savings on the server. */
export function SavingsRoute() {
  const navigate = useNavigate()
  const [year, setYear] = useState<number>()
  const savings = useSavings(year)
  const accounts = useAccounts()
  const people = usePeople()
  const { answer, split, count } = useSavingsActions()
  const queries = [savings, accounts, people]
  const failed = queries.find((q) => q.error)?.error
  return (
    <SavingsPage
      data={savings.data && accounts.data && people.data && { savings: savings.data, accounts: accounts.data, people: people.data }}
      error={failed?.message}
      onRetry={() => void Promise.all(queries.map((q) => q.refetch()))}
      onYear={setYear}
      onAnswer={answer}
      onSplit={split}
      onCount={count}
      onOpenAccounts={() => void navigate({ to: '/accounts' })}
      onOpenPayment={({ date, from, to }) =>
        void navigate({
          to: '/transactions',
          search: { month: date.slice(0, 7), account: from === 'outside' ? to : from, kind: 'transfer' } as never,
        })
      }
    />
  )
}

export function SavingsPage({ data, error, onRetry, ...actions }: Props) {
  if (error) return <LoadFailed message={error} onRetry={onRetry} />
  if (!data) return <Loading />
  if (savingsAccounts(data.accounts).length === 0) return <NoPots onOpenAccounts={actions.onOpenAccounts} />
  return <Savings {...data} {...actions} />
}

function Savings({ savings, accounts, people, ...actions }: Data & Actions) {
  const { onYear, onAnswer, onSplit, onCount, onOpenPayment } = actions
  const { year, years, moves, income, hints } = savings
  const { t, i18n } = useTranslation()
  const [owner, setOwner] = useState<Account['owner']>()
  const [pot, setPot] = useState<number>()
  const [month, setMonth] = useState<number>()
  // The move stays while the sheet slides out.
  const [sheet, setSheet] = useState<{ open: boolean; move?: Move }>({ open: false })

  const all = savingsAccounts(accounts)
  const owners = [...people, 'shared' as const]
    .map((person) => ({ name: person === 'shared' ? t('accounts.shared') : person.name, id: person === 'shared' ? person : person.id }))
    .filter(({ id }) => all.some((a) => a.owner === id))
  const pots = all.filter((a) => owner === undefined || a.owner === owner)
  const shown = pots.filter((a) => pot === undefined || a.id === pot)
  useTint(typeof owner === 'number' ? personColor(owner) : undefined)

  // Archived pots have no line of their own any more, but a move to them was still a move of savings.
  const everything = new Set<TransferTarget>(accounts.filter((a) => groupOf(a.type) === 'savings').map((a) => a.id))
  const whole = owner === undefined && pot === undefined
  const view = whole ? everything : new Set<TransferTarget>(shown.map((a) => a.id))
  const sums = sumsOf(moves, everything, view)
  const net = sums.in - sums.out
  const share = whole
    ? shareSaved(
        sums,
        income.reduce((sum, x) => sum + x, 0),
      )
    : undefined
  const history = moves.flatMap((move) => {
    const side = sideOf(move, everything, view)
    return side && (!month || Number(move.date.slice(5, 7)) === month) ? [{ move, side }] : []
  })

  const money = (cents: number) => formatMoney(cents, i18n.language)
  const accountOf = (id: TransferTarget) => {
    const account = accounts.find((a) => a.id === id)
    return account ? accountName(account, people, t) : t('transfers.outside')
  }
  const close = () => setSheet((s) => ({ ...s, open: false }))
  const current = sheet.move && (moves.find((m) => m.id === sheet.move!.id) ?? sheet.move)

  /** Does something with a move, says so, and offers the way back. */
  async function change(act: () => Promise<Undoable>, text: string) {
    try {
      const { undo } = await act()
      const back = () => void undo().catch((problem: Error) => toast.error(problem.message))
      toast.success(text, { id: 'savings', action: { label: t('common.undo'), onClick: back } })
    } catch (problem) {
      toast.error((problem as Error).message)
    }
  }
  function chooseOwner(id?: Account['owner']) {
    setOwner(id)
    setPot(undefined)
  }

  return (
    <Columns
      still
      side={
        <>
          <div className="tabular-nums">
            <p className="text-muted-foreground">{t('savings.now')}</p>
            <p className="text-5xl font-light tracking-tight md:text-6xl">
              {money(shown.reduce((sum, a) => sum + a.balance, 0))}
            </p>
          </div>
          {owners.length > 1 && (
            <div role="group" aria-label={t('savings.whose')} className="flex flex-wrap gap-2">
              <TogglePill pressed={owner === undefined} onClick={() => chooseOwner()}>
                {t('accounts.everyone')}
              </TogglePill>
              {owners.map(({ id, name }) => (
                <TogglePill key={id} pressed={owner === id} onClick={() => chooseOwner(owner === id ? undefined : id)}>
                  {name}
                </TogglePill>
              ))}
            </div>
          )}
          <div className="flex w-full flex-col gap-6">
            <div className="-ml-3 self-start">
              <YearPicker
                value={year}
                years={years}
                onValueChange={(next) => {
                  setMonth(undefined)
                  onYear(next)
                }}
              />
            </div>
            <div className="tabular-nums">
              <p className="text-muted-foreground">{t(net < 0 ? 'savings.taken' : 'savings.saved', { year })}</p>
              <p className="text-3xl font-light tracking-tight">
                {money(Math.abs(net))}
                {share !== undefined && (
                  <span className="ml-3 text-base tracking-normal text-muted-foreground">
                    {t('savings.share', { percent: share })}
                  </span>
                )}
              </p>
              {(['movedIn', 'movedOut'] as const).map(
                (side) =>
                  sums[side] > 0 && (
                    <p key={side} className="mt-1 text-sm text-muted-foreground">
                      {t(`savings.${side}`)}: {money(sums[side])}
                    </p>
                  ),
              )}
            </div>
            <SavingsChart year={year} months={monthsOf(moves, everything, view)} chosen={month} onChoose={setMonth} />
          </div>
        </>
      }
    >
      <Panel className="flex flex-col gap-8">
        {hints.map((hint) => (
          <ChainCheck
            key={hint.id}
            hint={hint}
            accountOf={accountOf}
            onAnswer={(one) => change(() => onAnswer(hint, one), t(one ? 'savings.joinedNow' : 'savings.keptTwo'))}
          />
        ))}
        <Section title={t('savings.pots')}>
          <ul>
            {pots.map((account) => {
              const own = sumsOf(moves, everything, new Set([account.id]))
              const detail = (['in', 'out'] as const)
                .filter((side) => own[side] > 0)
                .map((side) => `${t(`savings.${side}`)} ${money(own[side])}`)
              return (
                <li key={account.id}>
                  <ListRow
                    mark={
                      <Mark color={account.owner === 'shared' ? undefined : personColor(account.owner)}>
                        <AccountIcon type={account.type} />
                      </Mark>
                    }
                    title={accountName(account, people, t)}
                    detail={detail.length > 0 && `${year}: ${detail.join(' · ')}`}
                    end={money(account.balance)}
                    pressed={pot === account.id}
                    onClick={() => setPot(pot === account.id ? undefined : account.id)}
                  />
                </li>
              )
            })}
          </ul>
        </Section>
        <Section title={t('savings.history')}>
          {(month || pot !== undefined) && (
            <div className="flex flex-wrap items-center justify-between gap-x-4">
              <p className="min-w-0 text-sm text-muted-foreground">
                {[
                  month && formatMonth(`${year}-${String(month).padStart(2, '0')}`, i18n.language),
                  pot !== undefined && accountOf(pot),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <Button
                variant="ghost"
                className="max-md:-ml-4 md:-mr-4"
                onClick={() => {
                  setMonth(undefined)
                  setPot(undefined)
                }}
              >
                {t('transactions.showAll')}
              </Button>
            </div>
          )}
          {history.length === 0 ? (
            <p className="text-muted-foreground">{t(whole && !month ? 'savings.quietYear' : 'savings.quiet', { year })}</p>
          ) : (
            <LongList key={`${year}-${month}-${pot}-${owner}`} step={12} items={history}>
              {({ move, side }) => (
                <li key={move.id}>
                  <ListRow
                    mark={<SideMark side={side} counted={move.counted} />}
                    // The other side of what was paid in or taken out is a press away: names of accounts are long.
                    title={
                      side === 'in'
                        ? accountOf(move.to)
                        : side === 'out'
                          ? accountOf(move.from)
                          : `${accountOf(move.from)} → ${accountOf(move.to)}`
                    }
                    detail={[
                      formatDate(move.date, i18n.language),
                      t(`savings.${side}`),
                      move.through && t('savings.through', { account: accountOf(move.through) }),
                      !move.counted && t('savings.notCounted'),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    end={money(move.amount)}
                    faint={!move.counted}
                    onClick={() => setSheet({ open: true, move })}
                  />
                </li>
              )}
            </LongList>
          )}
        </Section>
      </Panel>
      {current && (
        <MoveSheet
          open={sheet.open}
          onClose={close}
          move={current}
          side={sideOf(current, everything, everything) ?? 'between'}
          accountOf={accountOf}
          onCount={(counted) =>
            void change(() => onCount(current, counted), t(counted ? 'savings.counted' : 'savings.uncounted'))
          }
          onSplit={() => {
            close()
            void change(() => onSplit(current), t('savings.splitNow'))
          }}
          onOpenPayment={() => onOpenPayment(current)}
        />
      )}
    </Columns>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-xl font-medium tracking-tight">
        {title}
      </h2>
      {children}
    </section>
  )
}

/** The same directions and colours as in the chart. What is not counted is not in the chart: no colour. */
function SideMark({ side, counted }: { side: Side; counted: boolean }) {
  if (side === 'in') {
    return (
      <Mark color={counted ? 'var(--series-1)' : undefined}>
        <ArrowUpIcon strokeWidth={1.5} />
      </Mark>
    )
  }
  if (side === 'out') {
    return (
      <Mark color={counted ? 'var(--series-2)' : undefined}>
        <ArrowDownIcon strokeWidth={1.5} />
      </Mark>
    )
  }
  return (
    <Mark>
      <ArrowLeftRightIcon strokeWidth={1.5} />
    </Mark>
  )
}

function NoPots({ onOpenAccounts }: Pick<Actions, 'onOpenAccounts'>) {
  const { t } = useTranslation()
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia className="size-24 rounded-full bg-secondary">
          <PiggyBankIcon aria-hidden className="size-9" strokeWidth={1.5} />
        </EmptyMedia>
        <EmptyTitle className="text-2xl">{t('savings.noPots')}</EmptyTitle>
        <EmptyDescription className="text-base">{t('savings.noPotsHint')}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button onClick={onOpenAccounts}>{t('savings.openAccounts')}</Button>
      </EmptyContent>
    </Empty>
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
            <Skeleton className="h-64 w-full" />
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
