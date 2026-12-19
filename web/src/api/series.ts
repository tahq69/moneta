import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'

import type { SeriesAnswer } from '@/components/SeriesNote'
import type {
  NewSeries,
  Series,
  SeriesChange,
  SeriesDetails,
  SeriesFields,
  SeriesGuess,
  SeriesOverview,
  Suggestion,
} from '@/lib/recurring'
import { type Condition, type Done, startConditions } from '@/lib/rules'
import type { Transaction } from '@/lib/transactions'

import { CATEGORIES, TRANSACTIONS } from './categories'
import { api, unwrap } from './client'
import { ruleFromApi } from './rules'
import type { components } from './schema'
import { fromApi as transactionFromApi } from './transactions'

type Schemas = components['schemas']
type Undoable = Pick<Done, 'undo'>

export const SERIES = ['series'] as const
/** The same as in ./rules, which imports this file. */
const RULES = ['rules'] as const

/** The keys of what a recurring payment changes: its payments, the rules about it. */
const CHANGED = [SERIES, TRANSACTIONS, RULES, CATEGORIES] as const

/** The API leaves out what a change does not have; the pages know the two kinds. */
const changeFromApi = (change?: Schemas['SeriesChange']): SeriesChange | undefined => {
  if (change?.kind === 'price' && change.from !== undefined && change.to !== undefined && change.on) {
    return { kind: 'price', from: change.from, to: change.to, on: change.on }
  }
  if (change?.kind === 'stopped' && change.last) return { kind: 'stopped', last: change.last }
  return undefined
}

const seriesFromApi = ({ change, ...series }: Schemas['Series']): Series => ({ ...series, change: changeFromApi(change) })

const toFields = ({ name, kind, every, next, amount, varies, account, payday }: SeriesFields): Schemas['SeriesFields'] => ({
  name,
  kind,
  every,
  next,
  amount,
  varies,
  account,
  payday,
})

/** The recurring payments, what is due in a month (missing: this month), and what looks recurring. */
export function useSeriesOverview(month?: string) {
  return useQuery({
    queryKey: [...SERIES, 'overview', month],
    // The page moves from one month to the next by itself: the old one stays until the new one is here.
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<SeriesOverview> => {
      const { today, month: shown, months, dues, series, suggestions } = await unwrap(
        api.GET('/api/series', { params: { query: { month } } }),
      )
      return { today, month: shown, months, dues, series: series.map(seriesFromApi), suggestions }
    },
  })
}

/** One recurring payment with its payments and its rules. `ruleOf` names the rules that joined payments. */
export function useSeriesDetails(id: number, ruleOf?: (id: number) => string | undefined) {
  return useQuery({
    queryKey: [...SERIES, 'one', id],
    queryFn: async (): Promise<SeriesDetails> => {
      const { today, series, payments, rules } = await unwrap(api.GET('/api/series/{id}', { params: { path: { id } } }))
      return {
        today,
        series: seriesFromApi(series),
        payments: payments.map((x) => transactionFromApi(x, ruleOf)),
        rules: rules.map(ruleFromApi),
      }
    },
  })
}

export function useSeriesActions() {
  const queryClient = useQueryClient()
  const changed = async <T>(call: Promise<T>) => {
    const result = await call
    await Promise.all(CHANGED.map((queryKey) => queryClient.invalidateQueries({ queryKey, refetchType: 'all' })))
    return result
  }
  /** A change that the server can undo. */
  const done = async (call: Promise<Schemas['DoneBody']>): Promise<Done> => {
    const { changed: count, undo } = await changed(call)
    return { changed: count, undo: () => changed(unwrap(api.POST('/api/undo/{id}', { params: { path: { id: undo } } }))) }
  }
  const path = (id: number) => ({ params: { path: { id } } })

  return {
    /** By hand. With the words of a statement a rule finds its payments, now and later. */
    add: ({ words, ...fields }: NewSeries) => done(unwrap(api.POST('/api/series', { body: { ...toFields(fields), words } }))),
    accept: ({ key, name }: Suggestion): Promise<Undoable> =>
      done(unwrap(api.POST('/api/series/suggestions/accept', { body: { key, name } }))),
    dismiss: ({ key }: Suggestion): Promise<Undoable> =>
      done(unwrap(api.POST('/api/series/suggestions/dismiss', { body: { key } }))),
    answer: ({ id }: Series, answer: SeriesAnswer): Promise<Undoable> =>
      done(unwrap(api.POST('/api/series/{id}/answer', { ...path(id), body: { answer } }))),
    save: (id: number, fields: SeriesFields) => done(unwrap(api.PUT('/api/series/{id}', { ...path(id), body: toFields(fields) }))),
    setEnded: (id: number, ended: boolean): Promise<Undoable> =>
      done(unwrap(api.PUT('/api/series/{id}/ended', { ...path(id), body: { ended } }))),
    /** Its payments stay, only nothing holds them together any more. */
    remove: (id: number): Promise<Undoable> => done(unwrap(api.DELETE('/api/series/{id}', path(id)))),
    skip: (id: number): Promise<Undoable> => done(unwrap(api.POST('/api/series/{id}/skip', path(id)))),

    /** Looks for payments like this one, to see how often they come. */
    async guess(payment: Transaction): Promise<SeriesGuess> {
      const conditions = startConditions(payment, !!payment.transfer)
      const { payments, pattern } = await unwrap(
        api.POST('/api/series/guess', { body: { payment: payment.id, conditions: conditions as Schemas['Condition'][] } }),
      )
      return { payments, pattern, looksFor: looksFor(conditions) }
    },
    /** By hand: this payment is one of a recurring payment, old or new. `alike`: others with the same words join too. */
    mark: (payment: Transaction, to: number | SeriesFields, alike: boolean) =>
      done(
        unwrap(
          api.PUT('/api/transactions/{id}/series', {
            ...path(payment.id),
            body: {
              series: typeof to === 'number' ? to : undefined,
              new: typeof to === 'number' ? undefined : toFields(to),
              conditions: alike ? (startConditions(payment, !!payment.transfer) as Schemas['Condition'][]) : undefined,
            },
          }),
        ),
      ),
    unmark: ({ id }: Transaction): Promise<Undoable> => done(unwrap(api.DELETE('/api/transactions/{id}/series', path(id)))),
  }
}

/** The words that tell the payments apart from others: "“Northern Mobile”". */
const looksFor = (conditions: Condition[]) =>
  conditions.flatMap((c) => (c.kind === 'text' ? c.words.map((word) => `“${word}”`) : [])).join(', ')
