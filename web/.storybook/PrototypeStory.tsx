import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider, useNavigate, useParams, useRouter, useSearch } from '@tanstack/react-router'
import { createContext, useContext, useState } from 'react'

import { AppLayout } from '@/components/AppLayout'
import { WhatsNewSheet } from '@/components/WhatsNewSheet'
import type { Account, Person } from '@/lib/accounts'
import type { Backup, BackupFolder } from '@/lib/backups'
import type { Category } from '@/lib/categories'
import type { PhoneAccess, Release } from '@/lib/computer'
import type { Attention } from '@/lib/dashboard'
import { type InstalmentFields, partOf, type Plan, usualPart } from '@/lib/debts'
import type { Batch, Format } from '@/lib/imports'
import type { ForecastEvent } from '@/lib/forecast'
import { type DebtResult, kindOf, type Pack, type Rule, type RuleDraft } from '@/lib/rules'
import type { SavingsYear } from '@/lib/savings'
import { readReportFilters, type Tag } from '@/lib/tags'
import { readFilters, type Transaction, type TransferTarget } from '@/lib/transactions'
import { AccountsPage } from '@/pages/AccountsPage'
import { DashboardPage } from '@/pages/DashboardPage'
import { DebtPage } from '@/pages/DebtPage'
import { DebtsPage } from '@/pages/DebtsPage'
import { EmptyPage } from '@/pages/EmptyPage'
import { ForecastPage } from '@/pages/ForecastPage'
import { ImportPage } from '@/pages/ImportPage'
import { RecurringPage } from '@/pages/RecurringPage'
import { ReportsPage } from '@/pages/ReportsPage'
import { RulePage } from '@/pages/RulePage'
import { SavingsPage } from '@/pages/SavingsPage'
import { SchedulePage } from '@/pages/SchedulePage'
import { SeriesPage } from '@/pages/SeriesPage'
import { BackupsPage } from '@/pages/settings/BackupsPage'
import { CategoriesPage } from '@/pages/settings/CategoriesPage'
import { GeneralPage } from '@/pages/settings/GeneralPage'
import { ImportFormatsPage } from '@/pages/settings/ImportFormatsPage'
import { MembersPage } from '@/pages/settings/MembersPage'
import { RulesPage } from '@/pages/settings/RulesPage'
import { SettingsLayout } from '@/pages/settings/SettingsLayout'
import { TagsPage } from '@/pages/settings/TagsPage'
import { TagReportPage } from '@/pages/TagReportPage'
import { TaxReportPage } from '@/pages/TaxReportPage'
import { TransactionsPage } from '@/pages/TransactionsPage'

import { releases } from './fakeComputer'
import { type FakeDebt, TODAY } from './fakeDebts'
import { accounts as someAccounts, fakeActions, people as somePeople } from './fakeHousehold'
import { type FakeSeries, series as someSeries } from './fakeSeries'
import { olderTagged, taggedPayments } from './fakeTags'
import { taxPayments } from './fakeTax'
import { transactions as someTransactions } from './fakeTransactions'
import { useFakeCash } from './useFakeCash'
import { useFakeComputer } from './useFakeComputer'
import { useFakeDashboard } from './useFakeDashboard'
import { useFakeDebts } from './useFakeDebts'
import { useFakeImports } from './useFakeImports'
import { useFakeRules } from './useFakeRules'
import { useFakeSavings } from './useFakeSavings'
import { useFakeSeries } from './useFakeSeries'
import { useFakeTags } from './useFakeTags'
import { useFakeTax } from './useFakeTax'
import { useFakeTransactions } from './useFakeTransactions'

type Props = {
  path:
    | '/'
    | '/accounts'
    | '/debts'
    | `/debts/${number}`
    | `/debts/${number}/schedule`
    | '/forecast'
    | '/import'
    | '/recurring'
    | `/recurring?${string}`
    | `/recurring/${number}`
    | '/savings'
    | '/transactions'
    | `/transactions?${string}`
    | '/rules/new'
    | `/rules/new?${string}`
    | `/rules/${number}`
    | '/reports'
    | `/reports/tags/${number}`
    | `/reports/tags/${number}?${string}`
    | `/reports/tax/${number}`
    | `/reports/tax/${number}?person=${number}`
    | '/settings/rules'
    | '/settings/tags'
    | '/settings/general'
    | '/settings/backups'
    | '/settings/categories'
    | '/settings/members'
    | '/settings/import-profiles'
  accounts?: Account[]
  people?: Person[]
  batches?: Batch[]
  formats?: Format[]
  transactions?: Transaction[]
  categories?: Category[]
  rules?: Rule[]
  packs?: Pack[]
  tags?: Tag[]
  savings?: SavingsYear[]
  /** Payments from before, that only the reports look at. */
  earlier?: Transaction[]
  /** The newest year whose tax rules Moneta knows. */
  taxRules?: number
  series?: FakeSeries[]
  /** "2026-11-18": nothing after it has happened yet. */
  today?: string
  debts?: FakeDebt[]
  backups?: Backup[]
  folder?: BackupFolder
  phone?: PhoneAccess
  /** The story is seen on a phone, and not on the computer where Moneta runs. */
  onPhone?: boolean
  /** Moneta was updated: what this person has not seen yet. */
  news?: Release[]
  plan?: Plan
  schedules?: Record<number, InstalmentFields[]>
  /** The data never comes. */
  loading?: boolean
  /** The data could not be loaded, until "Try again". */
  error?: string
  /** Saving and removing are refused with this message. */
  refuse?: string
}

const Household = createContext<ReturnType<typeof useHousehold> | null>(null)

function useHousehold({ accounts: a = someAccounts, people: p = somePeople, loading, error, refuse, ...lists }: Props) {
  const [plain, setAccounts] = useState(a)
  const [people, setPeople] = useState(p)
  const [failed, setFailed] = useState(!!error)
  const actions = fakeActions(setAccounts, setPeople)
  const { today = TODAY, series: known = someSeries } = lists
  // What nobody called recurring yet has no mark.
  const ready = (list: Transaction[]) =>
    list
      .filter((x) => x.date <= today)
      .map((x) => (x.series === undefined || known.some((s) => s.id === x.series) ? x : { ...x, series: undefined, seriesBy: undefined }))
  const [own] = useState(() => ({ transactions: ready(lists.transactions ?? someTransactions), older: lists.earlier ? [] : ready(olderTagged), tagged: lists.earlier ?? [...taggedPayments, ...taxPayments] }))
  const payments = useFakeTransactions({ ...own, categories: lists.categories, refuse })
  const cash = useFakeCash({ accounts: plain, payments, today, saveAccount: refuse ? () => Promise.reject(new Error(refuse)) : actions.saveAccount })
  const { accounts } = cash
  const imports = useFakeImports({ batches: lists.batches, formats: lists.formats, accounts, setAccounts, refuse })
  const tags = useFakeTags({ tags: lists.tags, payments, refuse })
  const tax = useFakeTax({ today, payments, accounts, savings: lists.savings, known: lists.taxRules, refuse })
  const debts = useFakeDebts({ debts: lists.debts, plan: lists.plan, schedules: lists.schedules, payments, refuse })
  const rules = useFakeRules({ rules: lists.rules, packs: lists.packs, payments, debts: debts.debts, tags: tags.tags, accounts, people, refuse })
  const series = useFakeSeries({ series: known, today, payments, debts: debts.debts, accounts, people, refuse })
  const savings = useFakeSavings({ years: lists.savings, refuse })
  const computer = useFakeComputer({
    today,
    backups: lists.backups,
    folder: lists.folder,
    phone: lists.phone,
    accounts,
    transactions: payments.transactions,
    refuse,
  })
  const dashboard = useFakeDashboard({ today, accounts, payments, debts, series, savings, imports, rules, computer, withdrawals: cash.withdrawals('all').length, refuse })
  const withRules = <T extends Tag>(tag: T): T => ({ ...tag, rules: rules.rules.filter((r) => r.tags?.includes(tag.id)).length })
  const refused = () => Promise.reject(new Error(refuse))
  return {
    accounts,
    people: people.map((person) => ({ ...person, accounts: accounts.filter((x) => x.owner === person.id).length })),
    imports,
    payments,
    cash,
    debts,
    rules,
    tags: { ...tags, tags: tags.tags.map(withRules), costs: tags.costs.map(withRules) },
    tax,
    series,
    savings,
    dashboard,
    computer,
    here: !lists.onPhone,
    news: lists.news,
    loading,
    error: failed ? error : undefined,
    retry: () => setFailed(false),
    actions: refuse
      ? {
          ...actions,
          saveAccount: refused,
          archiveAccount: refused,
          deleteAccount: refused,
          forgetName: refused,
          savePerson: refused,
          removePerson: refused,
        }
      : actions,
  }
}

type To = { to: string; search?: object }
const PLACES: Record<Attention['kind'], To> = {
  below: { to: '/forecast' },
  late: { to: '/recurring' },
  balance: { to: '/import' },
  backup: { to: '/settings/backups' },
  bank_ends: { to: '/settings/banks' },
  bank_failed: { to: '/settings/banks' },
  old: { to: '/import' },
  unsorted: { to: '/transactions', search: { month: 'all', category: 'none' } },
  transfers: { to: '/transactions', search: { month: 'all' } },
  cash: { to: '/transactions', search: { month: 'all' } },
  loan: { to: '/debts' },
  price: { to: '/recurring' },
  stopped: { to: '/recurring' },
  savings: { to: '/savings' },
  recurring: { to: '/recurring' },
  rules: { to: '/settings/rules' },
}
const placeToOpen = ({ series, debt }: Pick<ForecastEvent, 'series' | 'debt'>): To => ({ to: debt ? `/debts/${debt}` : `/recurring/${series}` })

function Dashboard() {
  const { accounts, people, payments, dashboard, news, loading, error, retry } = useContext(Household)!
  const navigate = useNavigate()
  const [fresh, setFresh] = useState(!!news)
  const open = ({ to, search }: To) => void navigate({ to: to as never, search: search as never })
  const { data } = dashboard
  return (
    <>
      <WhatsNewSheet open={fresh} onClose={() => setFresh(false)} releases={news ?? []} updated onOpen={(to) => open({ to })} />
      <DashboardPage
        data={loading ? undefined : { ...data, categories: payments.categories, accounts, people }}
        error={error}
        onRetry={retry}
        onOpenAttention={(item) => open(item.kind === 'late' ? placeToOpen(item) : PLACES[item.kind])}
        onOpenForecast={() => open({ to: '/forecast' })}
        onOpenEvent={(event) => open(placeToOpen(event))}
        onOpenPayments={(part) =>
          open({ to: '/transactions', search: { month: data.month, ...(part === 'debts' ? { kind: 'debt' } : { category: part }) } })
        }
        onOpenRecurring={() => open({ to: '/recurring' })}
        onOpenDebts={() => open({ to: '/debts' })}
        onOpenSavings={() => open({ to: '/savings' })}
        onOpenAccounts={() => open({ to: '/accounts' })}
        onOpenImport={() => open({ to: '/import' })}
      />
    </>
  )
}

function General() {
  const { computer, here, loading, error, retry } = useContext(Household)!
  const navigate = useNavigate()
  return (
    <GeneralPage
      data={loading ? undefined : { computer: computer.computer, releases }}
      error={error}
      onRetry={retry}
      here={here}
      onOpen={(to) => void navigate({ to: to as never })}
      {...computer.general}
    />
  )
}

function Backups() {
  const { computer, here, loading, error, retry } = useContext(Household)!
  const navigate = useNavigate()
  return (
    <BackupsPage
      data={loading ? undefined : computer.backups}
      error={error}
      onRetry={retry}
      here={here}
      onLogIn={() => void navigate({ to: '/' })}
      {...computer.actions}
    />
  )
}

function LookAhead() {
  const { accounts, people, payments, debts, dashboard, loading, error, retry } = useContext(Household)!
  const navigate = useNavigate()
  return (
    <ForecastPage
      data={loading ? undefined : { forecast: dashboard.data.forecast, categories: payments.categories, debts: debts.debts, accounts, people }}
      error={error}
      onRetry={retry}
      onBack={() => void navigate({ to: '/' })}
      onOpenEvent={(event) => void navigate({ to: placeToOpen(event).to as never })}
      onOpenRecurring={() => void navigate({ to: '/recurring' })}
      onCount={dashboard.onCount}
    />
  )
}

function Accounts() {
  const { accounts, people, payments, cash, loading, error, retry, actions } = useContext(Household)!
  return (
    <AccountsPage
      cash={{ ...cash.tools, categories: payments.categories, recent: payments.recent }}
      data={loading ? undefined : { accounts, people }}
      error={error}
      onRetry={retry}
      onSave={actions.saveAccount}
      onArchive={actions.archiveAccount}
      onDelete={actions.deleteAccount}
      onForget={actions.forgetName}
    />
  )
}

function Members() {
  const { people, loading, error, retry, actions } = useContext(Household)!
  return (
    <MembersPage
      people={loading ? undefined : people}
      error={error}
      onRetry={retry}
      onSave={actions.savePerson}
      onRemove={actions.removePerson}
    />
  )
}

function Import() {
  const { accounts, people, imports, loading, error, retry, actions } = useContext(Household)!
  const navigate = useNavigate()
  return (
    <ImportPage
      data={loading ? undefined : { accounts, people, batches: imports.batches, formats: imports.formats }}
      error={error}
      onRetry={retry}
      onSaveAccount={actions.saveAccount}
      onOpenAccounts={() => void navigate({ to: '/accounts' })}
      onOpenUnsorted={() => void navigate({ to: '/transactions', search: { category: 'none' } as never })}
      onOpenTransfers={({ account }) =>
        void navigate({ to: '/transactions', search: { account, kind: 'transfer' } as never })
      }
      {...imports.actions}
    />
  )
}

function ImportFormats() {
  const { imports, loading, error, retry } = useContext(Household)!
  const navigate = useNavigate()
  return (
    <ImportFormatsPage
      formats={loading ? undefined : imports.formats}
      error={error}
      onRetry={retry}
      onOpenImport={() => void navigate({ to: '/import' })}
      {...imports.formatActions}
    />
  )
}

function Transactions() {
  const { accounts, people, payments, cash, debts, rules, tags, tax, series, loading, error, retry } = useContext(Household)!
  const filters = readFilters(useSearch({ strict: false }))
  const navigate = useNavigate()
  const { data, onMore } = payments.read(filters)
  return (
    <TransactionsPage
      filters={filters}
      data={loading ? undefined : { ...data, transactions: data.transactions.map((x) => ({ ...x, tax: tax.choiceOf(x) })), debts: debts.debts, series: series.series, rule: rules.nameOf(filters.rule), tags: tags.tags, withdrawals: cash.withdrawals(data.month), accounts, people }}
      cash={cash.tools}
      onWithdrawal={cash.onWithdrawal}
      error={error}
      onRetry={retry}
      onFilters={(next) => void navigate({ to: '/transactions', search: next as never, resetScroll: false })}
      onMore={onMore}
      onOpenImport={() => void navigate({ to: '/import' })}
      onMakeRule={({ id, category, transfer, debt }) =>
        void navigate({ to: '/rules/new' as never, search: { payment: id, category, transfer: transfer?.with, debt: debt?.id } as never })
      }
      onOpenDebt={(id) => void navigate({ to: (id ? `/debts/${id}` : '/debts') as never })}
      onOpenRule={(id) => void navigate({ to: `/rules/${id}` as never })}
      onRelease={rules.onRelease}
      {...payments.actions}
      {...debts.paymentActions}
      onOpenSeries={(id) => void navigate({ to: `/recurring/${id}` as never })}
      {...series.paymentActions}
      onNewTag={tags.onNew}
      onTax={tax.onChoose}
      onOpenTag={(id) => void navigate({ to: `/reports/tags/${id}` as never })}
    />
  )
}

function RuleOne() {
  const { accounts, people, payments, debts, rules, tags, series, loading, error, retry } = useContext(Household)!
  const { history } = useRouter()
  const navigate = useNavigate()
  const { id } = useParams({ strict: false }) as { id?: string }
  const search = useSearch({ strict: false }) as { payment?: number; category?: number; transfer?: TransferTarget; debt?: number; series?: number; tag?: number }
  // As it was when the page opened: saving changes it, and the page still slides away.
  const [rule] = useState(() => [...rules.rules, ...series.rules].find((r) => r.id === Number(id)))
  const [payment] = useState(() => payments.transactions.find((x) => x.id === search.payment))
  const { categories, recent } = payments
  const { category, transfer } = search
  const debt = debts.debts.find((d) => d.id === search.debt)
  const placeOf = (draft: RuleDraft) => (kindOf(draft) === 'series' ? series : rules)
  const pays: DebtResult | undefined = debt && { to: debt.id, part: payment?.debt ? partOf(payment) : usualPart(debt) }
  return (
    <RulePage
      data={loading ? undefined : { payment, rule, category, transfer, debt: pays, series: search.series, tags: search.tag ? [search.tag] : undefined, allTags: tags.tags, categories, recent, debts: debts.debts, allSeries: series.series, accounts, people }}
      error={error}
      onRetry={retry}
      onPreview={(draft, extras) => placeOf(draft).onPreview(draft, rule, extras)}
      onSave={(draft, extras) => placeOf(draft).onSave(draft, extras, rule)}
      onNewTag={tags.onNew}
      onOnly={(one, result) => placeOf({ conditions: [], ...result }).onOnly(one, result)}
      onBack={() =>
        history.canGoBack() ? history.back() : void navigate({ to: (payment ? '/transactions' : '/settings/rules') as never })
      }
    />
  )
}

function Recurring() {
  const { accounts, people, payments, debts, series, loading, error, retry } = useContext(Household)!
  const navigate = useNavigate()
  const { month } = useSearch({ strict: false }) as { month?: string }
  return (
    <RecurringPage
      data={loading ? undefined : { ...series.overview(month), categories: payments.categories, debts: debts.debts, accounts, people }}
      error={error}
      onRetry={retry}
      onMonth={(next) => void navigate({ to: '/recurring', search: { month: next } as never, resetScroll: false })}
      onOpen={(id) => void navigate({ to: `/recurring/${id}` as never })}
      onOpenDebt={(id) => void navigate({ to: `/debts/${id}` as never })}
      onOpenImport={() => void navigate({ to: '/import' })}
      onAnswer={series.onAnswer}
      {...series.pageActions}
    />
  )
}

function RecurringOne() {
  const { accounts, people, payments, series, loading, error, retry } = useContext(Household)!
  const navigate = useNavigate()
  const id = Number((useParams({ strict: false }) as { id?: string }).id)
  // One that was deleted is still on the page while that closes.
  const now = series.details(id)
  const [last, setLast] = useState(now)
  if (now && JSON.stringify(now) !== JSON.stringify(last)) setLast(now)
  const details = now ?? last
  const open = (month: string) => void navigate({ to: '/transactions', search: { month, series: id } as never })
  return (
    <SeriesPage
      data={loading || !details ? undefined : { ...details, categories: payments.categories, accounts, people }}
      error={error}
      onRetry={retry}
      onBack={() => void navigate({ to: '/recurring' as never })}
      onOpenPayment={({ date }) => open(date.slice(0, 7))}
      onOpenPayments={() => open('all')}
      onMakeRule={() => void navigate({ to: '/rules/new' as never, search: { series: id } as never })}
      onChangeRule={(rule) => void navigate({ to: `/rules/${rule.id}` as never })}
      onAnswer={(answer) => series.onAnswer(details!.series, answer)}
      {...series.actionsOf(id)}
    />
  )
}

function Savings() {
  const { accounts, people, savings, loading, error, retry } = useContext(Household)!
  const navigate = useNavigate()
  return (
    <SavingsPage
      data={loading ? undefined : { ...savings.data, accounts, people }}
      error={error}
      onRetry={retry}
      onOpenAccounts={() => void navigate({ to: '/accounts' })}
      onOpenPayment={({ date, from, to }) =>
        void navigate({
          to: '/transactions',
          search: { month: date.slice(0, 7), account: from === 'outside' ? to : from, kind: 'transfer' } as never,
        })
      }
      {...savings.actions}
    />
  )
}

function Debts() {
  const { debts, loading, error, retry } = useContext(Household)!
  const navigate = useNavigate()
  return (
    <DebtsPage
      data={loading ? undefined : debts.overview}
      error={error}
      onRetry={retry}
      onOpen={({ id }) => void navigate({ to: `/debts/${id}` as never })}
      {...debts.actions}
    />
  )
}

function DebtOne() {
  const { accounts, people, debts, rules, loading, error, retry } = useContext(Household)!
  const navigate = useNavigate()
  const id = Number((useParams({ strict: false }) as { id?: string }).id)
  // A debt that was deleted is still on the page while that closes.
  const now = debts.details(id)
  const [last, setLast] = useState(now)
  if (now && now.debt !== last?.debt && JSON.stringify(now) !== JSON.stringify(last)) setLast(now)
  const details = now ?? last
  const own = rules.rules.filter(
    ({ debt }) => debt && (debt.to === id || (debt.to === 'reference' && details?.debt.reference && details.payments.some((p) => p.transaction.by?.source === 'rule'))),
  )
  const search = { month: 'all', debt: id }
  return (
    <DebtPage
      data={loading || !details ? undefined : { ...details, rules: own, today: TODAY, accounts, people }}
      error={error}
      onRetry={retry}
      onBack={() => void navigate({ to: '/debts' })}
      onImportSchedule={() => void navigate({ to: `/debts/${id}/schedule` as never })}
      onOpenPayment={({ date }) => void navigate({ to: '/transactions', search: { ...search, month: date.slice(0, 7) } as never })}
      onOpenPayments={() => void navigate({ to: '/transactions', search: (details?.payments.length ? search : {}) as never })}
      onOpenRule={(rule) => void navigate({ to: `/rules/${rule.id}` as never })}
      onMakeRule={() => void navigate({ to: '/rules/new' as never, search: { debt: id } as never })}
      {...debts.actionsOf(id)}
    />
  )
}

function Schedule() {
  const { debts, loading, error, retry } = useContext(Household)!
  const navigate = useNavigate()
  const id = Number((useParams({ strict: false }) as { id?: string }).id)
  return (
    <SchedulePage
      debt={loading ? undefined : debts.debts.find((d) => d.id === id)}
      error={error}
      onRetry={retry}
      onRead={debts.onReadSchedule}
      onSave={(reading) => debts.onSaveSchedule(id, reading)}
      onBack={() => void navigate({ to: `/debts/${id}` as never })}
    />
  )
}

function Rules() {
  const { accounts, people, payments, debts, rules, tags, loading, error, retry } = useContext(Household)!
  const navigate = useNavigate()
  return (
    <RulesPage
      data={loading ? undefined : { rules: rules.rules, packs: rules.packs, suggestions: rules.suggestions, categories: payments.categories, debts: debts.debts, tags: tags.tags, accounts, people }}
      error={error}
      onRetry={retry}
      onNew={() => void navigate({ to: '/rules/new' as never })}
      onMake={({ payment, category }) => void navigate({ to: '/rules/new' as never, search: { payment, category } as never })}
      onChange={({ id }) => void navigate({ to: `/rules/${id}` as never })}
      onOpenPayments={({ id }) => void navigate({ to: '/transactions', search: { month: 'all', rule: id } as never })}
      {...rules.listActions}
    />
  )
}

function Categories() {
  const { payments, loading, error, retry } = useContext(Household)!
  return (
    <CategoriesPage
      categories={loading ? undefined : payments.categories}
      error={error}
      onRetry={retry}
      {...payments.categoryActions}
    />
  )
}

function Reports() {
  const { tags, tax, loading, error, retry } = useContext(Household)!
  const navigate = useNavigate()
  return (
    <ReportsPage
      taxes={loading ? undefined : tax.years}
      onOpenTax={(year) => void navigate({ to: `/reports/tax/${year}` as never })}
      tags={loading ? undefined : tags.costs}
      error={error}
      onRetry={retry}
      onOpenTag={({ id }) => void navigate({ to: `/reports/tags/${id}` as never })}
      onOpenTags={() => void navigate({ to: '/settings/tags' })}
      onOpenPayments={() => void navigate({ to: '/transactions' })}
    />
  )
}

function TagOne() {
  const { accounts, people, payments, debts, tags, loading, error, retry } = useContext(Household)!
  const navigate = useNavigate()
  const id = Number((useParams({ strict: false }) as { id?: string }).id)
  const filters = readReportFilters(useSearch({ strict: false }))
  // One that was deleted is still on the page while that closes.
  const now = tags.report(id, filters)
  const [last, setLast] = useState(now)
  if (now && JSON.stringify(now) !== JSON.stringify(last)) setLast(now)
  const report = now ?? last
  return (
    <TagReportPage
      data={loading || !report ? undefined : { report, tags: tags.tags, categories: payments.categories, debts: debts.debts, accounts, people }}
      error={error}
      onRetry={retry}
      filters={filters}
      onFilters={(next) => void navigate({ to: `/reports/tags/${id}` as never, search: next as never, resetScroll: false })}
      onBack={() => void navigate({ to: '/reports' })}
      onOpenPayment={({ date }) => void navigate({ to: '/transactions', search: { month: date.slice(0, 7), tag: id } as never })}
      onOpenPayments={() => void navigate({ to: '/transactions' })}
      onMakeRule={(tag) => void navigate({ to: '/rules/new' as never, search: { tag: tag.id } as never })}
      {...tags.actions}
    />
  )
}

function TaxOne() {
  const { accounts, people, tax, loading, error, retry } = useContext(Household)!
  const navigate = useNavigate()
  const year = Number((useParams({ strict: false }) as { year?: string }).year)
  const { person } = useSearch({ strict: false }) as { person?: number }
  const open = (to: number, one?: number) => void navigate({ to: `/reports/tax/${to}` as never, search: { person: one } as never, resetScroll: false })
  return (
    <TaxReportPage
      data={loading ? undefined : { report: tax.report(year), accounts, people }}
      error={error}
      onRetry={retry}
      person={person}
      onYear={(next) => open(next, person)}
      onPerson={(next) => open(year, next)}
      onBack={() => void navigate({ to: '/reports' })}
      onChoose={tax.onChoose}
      onOpenPayment={({ date }) => void navigate({ to: '/transactions', search: { month: date.slice(0, 7) } as never })}
      onOpenCategories={() => void navigate({ to: '/settings/categories' })}
    />
  )
}

function Tags() {
  const { tags, loading, error, retry } = useContext(Household)!
  const navigate = useNavigate()
  return (
    <TagsPage
      tags={loading ? undefined : tags.tags}
      error={error}
      onRetry={retry}
      onOpenReport={({ id }) => void navigate({ to: `/reports/tags/${id}` as never })}
      onMakeRule={({ id }) => void navigate({ to: '/rules/new' as never, search: { tag: id } as never })}
      {...tags.actions}
    />
  )
}

function createPrototypeRouter(path: string) {
  const root = createRootRoute({ component: AppLayout, notFoundComponent: () => <EmptyPage text="empty.dashboard" /> })
  const settings = createRoute({
    getParentRoute: () => root,
    path: '/settings',
    component: SettingsLayout,
    staticData: { title: 'nav.settings' },
  })
  return createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: '/', component: Dashboard, staticData: { title: 'nav.dashboard' } }),
      createRoute({ getParentRoute: () => root, path: '/forecast', component: LookAhead, staticData: { title: 'forecast.title' } }),
      createRoute({
        getParentRoute: () => root,
        path: '/accounts',
        component: Accounts,
        staticData: { title: 'nav.accounts' },
      }),
      createRoute({
        getParentRoute: () => root,
        path: '/import',
        component: Import,
        staticData: { title: 'nav.import' },
      }),
      createRoute({
        getParentRoute: () => root,
        path: '/transactions',
        component: Transactions,
        staticData: { title: 'nav.transactions' },
      }),
      createRoute({ getParentRoute: () => root, path: '/debts', component: Debts, staticData: { title: 'nav.debts' } }),
      createRoute({ getParentRoute: () => root, path: '/debts/$id', component: DebtOne, staticData: { title: 'nav.debts' } }),
      createRoute({ getParentRoute: () => root, path: '/debts/$id/schedule', component: Schedule, staticData: { title: 'nav.debts' } }),
      createRoute({ getParentRoute: () => root, path: '/recurring', component: Recurring, staticData: { title: 'nav.recurring' } }),
      createRoute({ getParentRoute: () => root, path: '/recurring/$id', component: RecurringOne, staticData: { title: 'nav.recurring' } }),
      createRoute({ getParentRoute: () => root, path: '/savings', component: Savings, staticData: { title: 'nav.savings' } }),
      createRoute({ getParentRoute: () => root, path: '/reports', component: Reports, staticData: { title: 'nav.reports' } }),
      createRoute({ getParentRoute: () => root, path: '/reports/tags/$id', component: TagOne, staticData: { title: 'nav.reports' } }),
      createRoute({ getParentRoute: () => root, path: '/reports/tax/$year', component: TaxOne, staticData: { title: 'nav.reports' } }),
      createRoute({ getParentRoute: () => root, path: '/rules/new', component: RuleOne, staticData: { title: 'settings.rules' } }),
      createRoute({ getParentRoute: () => root, path: '/rules/$id', component: RuleOne, staticData: { title: 'settings.rules' } }),
      settings.addChildren([
        createRoute({ getParentRoute: () => settings, path: '/general', component: General }),
        createRoute({ getParentRoute: () => settings, path: '/backups', component: Backups }),
        createRoute({ getParentRoute: () => settings, path: '/rules', component: Rules }),
        createRoute({ getParentRoute: () => settings, path: '/tags', component: Tags }),
        createRoute({ getParentRoute: () => settings, path: '/categories', component: Categories }),
        createRoute({ getParentRoute: () => settings, path: '/members', component: Members }),
        createRoute({ getParentRoute: () => settings, path: '/import-profiles', component: ImportFormats }),
      ]),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
  })
}

/** Pages whose API does not exist yet, inside the app's layout and on invented data that can be changed. */
export function PrototypeStory(props: Props) {
  const [router] = useState(() => createPrototypeRouter(props.path))
  return (
    <Household value={useHousehold(props)}>
      <RouterProvider router={router as never} />
    </Household>
  )
}
