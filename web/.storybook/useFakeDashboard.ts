import { useState } from 'react'

import { type Account, groupOf } from '@/lib/accounts'
import { trouble } from '@/lib/backups'
import { type Attention, byWeight, type DashboardData } from '@/lib/dashboard'
import { addDays, balancesOf, daysBetween, type Forecast, type ForecastEvent, shortAccounts } from '@/lib/forecast'
import { isOpen } from '@/lib/recurring'
import { savingsAccounts, sumsOf } from '@/lib/savings'
import { moveMonth, type TransferTarget } from '@/lib/transactions'

import { olderDebtPayments } from './fakeDebts'
import type { useFakeComputer } from './useFakeComputer'
import type { useFakeDebts } from './useFakeDebts'
import type { useFakeImports } from './useFakeImports'
import type { useFakeRules } from './useFakeRules'
import type { useFakeSavings } from './useFakeSavings'
import type { useFakeSeries } from './useFakeSeries'
import type { useFakeTransactions } from './useFakeTransactions'

type Options = {
  today: string
  accounts: Account[]
  payments: ReturnType<typeof useFakeTransactions>
  debts: ReturnType<typeof useFakeDebts>
  series: ReturnType<typeof useFakeSeries>
  savings: ReturnType<typeof useFakeSavings>
  imports: ReturnType<typeof useFakeImports>
  rules: ReturnType<typeof useFakeRules>
  computer: ReturnType<typeof useFakeComputer>
  /** How many withdrawals wait for an answer. */
  withdrawals: number
  /** Saving is refused with this message. */
  refuse?: string
}

const AHEAD = 90 // days
const OLD = 14 // days without a new payment
const soon = () => new Promise((resolve) => setTimeout(resolve, 200))

/** What the other lists mean for the days ahead, and what needs people. Stands in for the server. */
export function useFakeDashboard({ today, accounts, payments, debts, series, savings, imports, rules, computer, withdrawals, refuse }: Options) {
  const [left, setLeft] = useState<number[]>([]) // accounts that people left out
  const all = [...payments.transactions, ...payments.older, ...olderDebtPayments].toSorted((a, b) => b.date.localeCompare(a.date))

  function forecast(): Forecast | undefined {
    if (series.series.length === 0) return undefined
    const own = accounts
      .filter((a) => !a.archived && groupOf(a.type) === 'everyday')
      .map(({ id, balance }) => ({ id, balance, counted: !left.includes(id) }))
    const counted = new Set<TransferTarget>(own.filter((a) => a.counted).map((a) => a.id))
    const month = today.slice(0, 7)
    const end = addDays(today, AHEAD)
    const events = [-1, 0, 1, 2, 3].flatMap((by) =>
      series
        .overview(moveMonth(month, by))
        .dues.filter((due) => isOpen(due) && due.date <= end)
        .filter((due) => !due.debt || (by >= 0 && due.date > debts.debts.find((d) => d.id === due.debt)!.asOf))
        .flatMap((due): ForecastEvent[] => {
          const last = all.find((x) => (due.debt ? x.debt?.id === due.debt : x.series === due.series))
          const account = due.account ?? last?.account ?? own[0]?.id
          const to = last?.transfer?.with
          if (account === undefined || (!counted.has(account) && !(to && counted.has(to)))) return []
          const { key, name, kind, category, date, amount, about, payday } = due
          const past = date < today
          return [
            {
              key,
              series: due.series,
              debt: due.debt,
              name,
              kind,
              category,
              account,
              to: typeof to === 'number' ? to : undefined,
              date: past ? today : date,
              late: past ? date : undefined,
              amount,
              about,
              payday,
            },
          ]
        }),
    )
    events.sort((a, b) => a.date.localeCompare(b.date))
    // Without a word from people the largest income is the payday.
    const income = events.filter((event) => event.kind === 'in' && event.date > today)
    const largest = Math.max(...income.map((event) => event.amount))
    const salary = income.find((event) => event.payday) ?? income.find((event) => event.amount === largest)
    for (const event of events) event.payday = event.series === salary?.series && !!salary
    const payday = salary?.date
    const until = payday ? addDays(payday, -1) : addDays(`${moveMonth(month, 1)}-01`, -1)
    const start = own.reduce((sum, a) => sum + (a.counted ? a.balance : 0), 0)
    const base = { today, payday, until, start, events, accounts: own }
    return { ...base, free: balancesOf(base, daysBetween(today, until)).at(-1)! }
  }
  const ahead = forecast()
  const { data: whole } = payments.read({ month: 'all' })
  const { data: newest } = payments.read({})

  function attention(): Attention[] {
    const items: Attention[] = []
    if (ahead) for (const short of shortAccounts(ahead, 30)) items.push({ kind: 'below', ...short })
    for (const { id, name, missing } of series.series) if (missing) items.push({ kind: 'late', name, date: missing, series: id })
    for (const { id, name, missing } of debts.debts) if (missing && missing < today) items.push({ kind: 'late', name, date: missing, debt: id })
    // Only the newest import of an account says anything about its balance.
    const checked = imports.batches.filter((batch, i) => imports.batches.findIndex((b) => b.account === batch.account) === i)
    for (const { account, balance } of checked) {
      if (balance && balance.statement !== balance.moneta) items.push({ kind: 'balance', account, difference: balance.statement - balance.moneta })
    }
    const problem = trouble(computer.backups.backups, computer.backups.folder, today)
    if (problem) items.push({ kind: 'backup', problem })
    const last = all[0]?.date
    if (last && daysBetween(last, today) > OLD) items.push({ kind: 'old', since: last })
    for (const { reference, lender } of debts.overview.unknown) items.push({ kind: 'loan', reference, lender })
    const changed = (kind: 'price' | 'stopped') => series.series.filter((s) => s.change?.kind === kind).length
    const counts: [Exclude<Attention['kind'], 'below' | 'late' | 'balance' | 'backup' | 'old' | 'loan' | 'bank_ends' | 'bank_failed'>, number][] = [
      ['unsorted', whole.summary.unsorted],
      ['transfers', whole.checks.length],
      ['cash', withdrawals],
      ['price', changed('price')],
      ['stopped', changed('stopped')],
      ['savings', savings.data.savings.hints.length],
      ['recurring', series.overview().suggestions.length],
      ['rules', rules.suggestions.length],
    ]
    for (const [kind, count] of counts) if (count > 0) items.push({ kind, count })
    return byWeight(items)
  }

  function saved() {
    const { year, moves } = savings.data.savings
    const pots = new Set<TransferTarget>(savingsAccounts(accounts).map((a) => a.id))
    const sums = sumsOf(moves.filter((move) => move.date <= today), pots, pots)
    return { year, saved: sums.in - sums.out }
  }

  const { plan, payoff, progress } = debts.overview
  const open = debts.debts.filter((d) => !d.closed)
  const data: DashboardData = {
    today,
    forecast: ahead,
    month: newest.months.at(-1),
    summary: newest.summary,
    attention: attention(),
    debts: {
      list: debts.debts,
      free: payoff.plan.free,
      monthly: open.reduce((sum, d) => sum + d.payment, plan.extra),
      progress,
    },
    savings: saved(),
  }
  return {
    data,
    async onCount(account: number, counted: boolean) {
      await soon()
      if (refuse) throw new Error(refuse)
      setLeft((ids) => (counted ? ids.filter((id) => id !== account) : [...ids, account]))
    },
  }
}
