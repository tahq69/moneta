import { useQuery, useQueryClient } from '@tanstack/react-query'

import { type Attention, byWeight, type DashboardData } from '@/lib/dashboard'
import { type Forecast, shortAccounts } from '@/lib/forecast'
import { savingsAccounts, sumsOf } from '@/lib/savings'

import { useAccounts } from './accounts'
import { api, unwrap } from './client'
import { useDebts } from './debts'
import { useSavings } from './savings'
import type { components } from './schema'
import { useTransactions } from './transactions'

type Schemas = components['schemas']

export const DASHBOARD = ['dashboard'] as const

/** How many days ahead an account may fall below zero before people hear of it. */
const SHORT_WITHIN = 30

/** The API names what needs people by kind; "below" is worked out here, from the days ahead. */
function attentionFromApi({ kind, name, date, series, debt, account, difference, count, reference, lender, problem }: Schemas['Attention']): Attention[] {
  switch (kind) {
    case 'backup':
      return problem === 'folder' || problem === 'late' ? [{ kind, problem }] : []
    case 'bank_ends':
      return [{ kind, name: name ?? '', date: date ?? '' }]
    case 'bank_failed':
      return [{ kind, name: name ?? '' }]
    case 'late':
      return [{ kind, name: name ?? '', date: date ?? '', series, debt }]
    case 'balance':
      return account === undefined ? [] : [{ kind, account, difference: difference ?? 0 }]
    case 'old':
      return [{ kind, since: date ?? '' }]
    case 'loan':
      return [{ kind, reference: reference ?? '', lender: lender ?? '' }]
    default:
      return [{ kind, count: count ?? 0 }]
  }
}

/** What is free until payday, and what needs people. The rest of the dashboard is made of the other lists. */
function useDashboardQuery() {
  return useQuery({
    queryKey: DASHBOARD,
    // Almost every change moves something here: it is asked again every time the page opens.
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: async () => {
      const { today, forecast, attention } = await unwrap(api.GET('/api/dashboard'))
      return { today, forecast: forecast as Forecast | undefined, attention }
    },
  })
}

/** Everything the dashboard shows, put together from its own answer and the lists of the other pages. */
export function useDashboard() {
  const dashboard = useDashboardQuery()
  const payments = useTransactions({})
  const debts = useDebts()
  const savings = useSavings()
  const accounts = useAccounts()
  const queries = [dashboard, payments, debts, savings, accounts]
  const error = queries.find((q) => q.error)?.error

  let data: DashboardData | undefined
  if (dashboard.data && payments.list && debts.data && savings.data && accounts.data) {
    const { today, forecast, attention } = dashboard.data
    const { plan, payoff, progress } = debts.data
    const open = debts.data.debts.filter((d) => !d.closed)
    const pots = new Set(savingsAccounts(accounts.data).map((a) => a.id))
    const sums = sumsOf(
      savings.data.moves.filter((move) => move.date <= today),
      pots,
      pots,
    )
    const items = [
      ...(forecast ? shortAccounts(forecast, SHORT_WITHIN).map((short): Attention => ({ kind: 'below', ...short })) : []),
      ...attention.flatMap(attentionFromApi),
    ]
    data = {
      today,
      forecast,
      month: payments.list.month || undefined,
      summary: payments.list.summary,
      attention: byWeight(items),
      debts: {
        list: debts.data.debts,
        free: payoff.plan.free,
        monthly: open.reduce((sum, d) => sum + d.payment, plan.extra),
        progress,
      },
      savings: { year: savings.data.year, saved: sums.in - sums.out },
    }
  }
  return { data, error, refetch: () => Promise.all(queries.map((q) => q.refetch())) }
}

/** The forecast switch: whether the money of an account is there to spend. */
export function useForecastActions() {
  const queryClient = useQueryClient()
  return {
    async count(account: number, counted: boolean) {
      await unwrap(api.PUT('/api/accounts/{id}/forecast', { params: { path: { id: account } }, body: { counted } }))
      await queryClient.invalidateQueries({ queryKey: DASHBOARD, refetchType: 'all' })
    },
  }
}
