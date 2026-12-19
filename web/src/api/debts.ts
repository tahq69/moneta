import { useQuery, useQueryClient } from '@tanstack/react-query'

import type { Source } from '@/components/SourceField'
import type {
  Debt,
  DebtFields,
  DebtMonth,
  DebtPayment,
  DebtsOverview,
  Instalment,
  InstalmentFields,
  Once,
  Payoff,
  Plan,
  ScheduleReading,
  ScheduleSettings,
} from '@/lib/debts'
import type { Done } from '@/lib/rules'
import type { DebtLink } from '@/lib/transactions'

import { CATEGORIES, TRANSACTIONS } from './categories'
import { api, unwrap } from './client'
import type { components } from './schema'
import { fromApi as transactionFromApi } from './transactions'

type Schemas = components['schemas']
type Undoable = Pick<Done, 'undo'>

export const DEBTS = ['debts'] as const
/** The same as in ./rules, which imports this file. */
const RULES = ['rules'] as const

/** The keys of what a debt changes: its payments, their categories, the rules about it. */
const CHANGED = [DEBTS, TRANSACTIONS, RULES, CATEGORIES] as const

/** The API names the debts by the text of the id: the pages work with numbers. */
const byId = (cents: Record<string, number>) => Object.fromEntries(Object.entries(cents).map(([id, value]) => [Number(id), value]))
const monthFromApi = ({ month, left, paid, interest, extra }: Schemas['DebtMonth']): DebtMonth => ({
  month,
  left: byId(left),
  paid,
  interest,
  ...(extra && { extra: byId(extra) }),
})

const courseFromApi = ({ free, interest, interestBy, months }: Schemas['DebtCourse']) => ({
  free,
  interest,
  interestBy: byId(interestBy),
  months: months.map(monthFromApi),
})

const payoffFromApi = ({ plan, baseline, strategies }: Schemas['DebtPayoff']): Payoff => ({
  plan: courseFromApi(plan),
  baseline: courseFromApi(baseline),
  strategies,
})

/** The debts, the saved plan and what it does. Closed debts are in it too. */
export function useDebts() {
  return useQuery({
    queryKey: DEBTS,
    queryFn: async (): Promise<DebtsOverview> => {
      const { today, debts, plan, payoff, past, progress, unknown } = await unwrap(api.GET('/api/debts'))
      return { today, debts, plan, payoff: payoffFromApi(payoff), past: past.map(monthFromApi), progress, unknown }
    },
  })
}

/** What the page of one debt shows, without its rules (those are the ones of useRules, by id). */
export type DebtData = {
  debt: Debt
  schedule: Instalment[]
  payments: DebtPayment[]
  past: DebtMonth[]
  course: DebtsOverview['payoff']['plan']
  /** The ids of the rules about it. */
  rules: number[]
}

/** @param ruleOf the name of the rule that sorted a payment; empty while the rules are not loaded. */
export function useDebt(id: number, ruleOf?: (id: number) => string | undefined) {
  return useQuery({
    queryKey: [...DEBTS, 'one', id],
    queryFn: async (): Promise<DebtData> => {
      const { debt, schedule, payments, past, course, rules } = await unwrap(api.GET('/api/debts/{id}', { params: { path: { id } } }))
      return {
        debt,
        schedule,
        payments: payments.map(({ transaction, due, extra }) => ({ transaction: transactionFromApi(transaction, ruleOf), due, extra })),
        past: past.map(monthFromApi),
        course: courseFromApi(course),
        rules,
      }
    },
  })
}

/** The bytes of a file or of pasted text, as base64 for the JSON body. */
async function toBase64(source: Source) {
  const bytes = typeof source === 'string' ? new TextEncoder().encode(source) : new Uint8Array(await source.arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

const toFields = ({ name, kind, lender, reference, original, balance, asOf, rate, payment, day }: DebtFields): Schemas['DebtFields'] => ({
  name,
  kind,
  lender,
  reference,
  original,
  balance,
  asOf,
  rate,
  payment,
  day,
})

export function useDebtActions() {
  const queryClient = useQueryClient()
  const changed = async <T>(call: Promise<T>) => {
    const result = await call
    await Promise.all(CHANGED.map((queryKey) => queryClient.invalidateQueries({ queryKey, refetchType: 'all' })))
    return result
  }
  /** A change that the server can undo. */
  const done = async (call: Promise<Schemas['DoneBody']>): Promise<Undoable> => {
    const { undo } = await changed(call)
    return { undo: () => changed(unwrap(api.POST('/api/undo/{id}', { params: { path: { id: undo } } }))) }
  }

  return {
    /** What a plan would do; nothing is saved. */
    async preview(plan: Plan, once?: Once): Promise<Payoff> {
      return payoffFromApi(await unwrap(api.POST('/api/debts/preview', { body: { plan, once } })))
    },
    savePlan: (plan: Plan) => changed(unwrap(api.PUT('/api/debts/plan', { body: plan }))),
    add: async (fields: DebtFields) => (await changed(unwrap(api.POST('/api/debts', { body: toFields(fields) })))).id,
    save: (id: number, fields: DebtFields) =>
      changed(unwrap(api.PUT('/api/debts/{id}', { params: { path: { id } }, body: toFields(fields) }))),
    setClosed: (id: number, closed: boolean) =>
      done(unwrap(api.PUT('/api/debts/{id}/closed', { params: { path: { id } }, body: { closed } }))),
    remove: (id: number) => done(unwrap(api.DELETE('/api/debts/{id}', { params: { path: { id } } }))),
    /** Without an old one it is new. */
    saveInstalment: (id: number, fields: InstalmentFields, old?: Instalment) =>
      changed(
        old
          ? unwrap(api.PUT('/api/debts/{id}/instalments/{instalment}', { params: { path: { id, instalment: old.id } }, body: fields }))
          : unwrap(api.POST('/api/debts/{id}/instalments', { params: { path: { id } }, body: fields })),
      ),
    deleteInstalment: (id: number, { id: instalment }: Instalment) =>
      done(unwrap(api.DELETE('/api/debts/{id}/instalments/{instalment}', { params: { path: { id, instalment } } }))),
    clearSchedule: (id: number) => done(unwrap(api.DELETE('/api/debts/{id}/instalments', { params: { path: { id } } }))),
    /** Only looks at the file; nothing is saved, the server keeps nothing. Without settings Moneta makes a guess. */
    async readSchedule(id: number, source: Source, settings?: ScheduleSettings): Promise<ScheduleReading> {
      const reading = await unwrap(
        api.POST('/api/debts/{id}/schedule/read', { params: { path: { id } }, body: { file: await toBase64(source), settings } }),
      )
      return { ...reading, fileName: typeof source === 'string' ? '' : source.name }
    },
    /** The same file again, read with the settings that were chosen. */
    async saveSchedule(id: number, source: Source, settings: ScheduleSettings) {
      await changed(unwrap(api.PUT('/api/debts/{id}/schedule', { params: { path: { id } }, body: { file: await toBase64(source), settings } })))
    },
    /** By hand: this payment pays a debt, and this much of it is interest. */
    markPayment: (transaction: number, link: DebtLink) =>
      done(unwrap(api.PUT('/api/transactions/{id}/debt', { params: { path: { id: transaction } }, body: link }))),
    unmarkPayment: (transaction: number) =>
      done(unwrap(api.DELETE('/api/transactions/{id}/debt', { params: { path: { id: transaction } } }))),
  }
}
