import { useQuery, useQueryClient } from '@tanstack/react-query'

import type { Done } from '@/lib/rules'
import type { ChainHint, Move, SavingsYear } from '@/lib/savings'

import { TRANSACTIONS } from './categories'
import { api, unwrap } from './client'
import type { components } from './schema'

type Schemas = components['schemas']
type Undoable = Pick<Done, 'undo'>

export const SAVINGS = ['savings'] as const

/** The API leaves out an own account that is not in Moneta; the pages call it 'outside'. */
const moveFromApi = ({ id, date, amount, from, to, through, counted, parts }: Schemas['Move']): Move & { parts?: number[] } => ({
  id,
  date,
  amount,
  from: from ?? 'outside',
  to: to ?? 'outside',
  through,
  counted,
  parts,
})

/** A year of savings. Without a year: the newest that has moves. */
export function useSavings(year?: number) {
  return useQuery({
    queryKey: [...SAVINGS, year],
    queryFn: async (): Promise<SavingsYear> => {
      const { year: shown, years, moves, income, hints } = await unwrap(api.GET('/api/savings', { params: { query: { year } } }))
      return {
        year: shown,
        years,
        moves: moves.map(moveFromApi),
        income,
        hints: hints.map(({ id, out, in: into }): ChainHint => ({ id, out: moveFromApi(out), in: moveFromApi(into) })),
      }
    },
  })
}

export function useSavingsActions() {
  const queryClient = useQueryClient()
  const changed = async <T>(call: Promise<T>) => {
    const result = await call
    await Promise.all([SAVINGS, TRANSACTIONS].map((queryKey) => queryClient.invalidateQueries({ queryKey })))
    return result
  }
  const join = (out: number, into: number, one: boolean) =>
    changed(unwrap(api.POST('/api/savings/chains', { body: { out, in: into, one } })))
  const split = (id: number) => changed(unwrap(api.DELETE('/api/transfers/{id}/group', { params: { path: { id } } })))
  const count = (id: number, counted: boolean) =>
    changed(unwrap(api.PUT('/api/transfers/{id}/counted', { params: { path: { id } }, body: { counted } })))

  return {
    /** One: the two are one move through another account. Two: that is remembered, and the hint goes. */
    async answer({ out, in: into }: ChainHint, one: boolean): Promise<Undoable> {
      await join(out.id, into.id, one)
      return {
        undo: () =>
          one
            ? split(into.id)
            : changed(unwrap(api.DELETE('/api/savings/chains', { params: { query: { out: out.id, in: into.id } } }))),
      }
    },
    async split(move: Move & { parts?: number[] }): Promise<Undoable> {
      await split(move.id)
      const [out, into] = move.parts ?? []
      return { undo: () => (out && into ? join(out, into, true) : Promise.resolve()) }
    },
    async count({ id }: Move, counted: boolean): Promise<Undoable> {
      await count(id, counted)
      return { undo: () => count(id, !counted) }
    },
  }
}
