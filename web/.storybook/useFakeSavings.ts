import { useState } from 'react'

import type { ChainHint, Move, SavingsYear } from '@/lib/savings'

import { savingsYears } from './fakeSavings'

type Options = {
  years?: SavingsYear[]
  /** Saving is refused with this message. */
  refuse?: string
}

const soon = () => new Promise((resolve) => setTimeout(resolve, 200))

/** Savings and their actions, on lists that live as long as the story. Stands in for the server. */
export function useFakeSavings({ years: some = savingsYears, refuse }: Options) {
  const [years, setYears] = useState(some)
  const [year, setYear] = useState(some[0].year)

  /** Changes the year that is shown, with a way back. */
  async function put(change: (old: SavingsYear) => Partial<SavingsYear>) {
    await soon()
    if (refuse) throw new Error(refuse)
    setYears((list) => list.map((y) => (y.year === year ? { ...y, ...change(y) } : y)))
    return {
      undo: async () => {
        await soon()
        setYears(years)
      },
    }
  }

  return {
    data: { savings: years.find((y) => y.year === year)! },
    actions: {
      onYear: setYear,
      onAnswer: (hint: ChainHint, one: boolean) =>
        put(({ moves, hints }) => ({
          hints: hints.filter((h) => h.id !== hint.id),
          moves: one
            ? moves
                .filter((m) => m.id !== hint.out.id)
                .map((m) => (m.id === hint.in.id ? { ...m, from: hint.out.from, through: Number(m.from) } : m))
            : moves,
        })),
      onSplit: ({ id }: Move) =>
        put(({ moves }) => ({
          moves: moves.flatMap((m): Move[] => {
            if (m.id !== id || !m.through) return [m]
            const { through, ...rest } = m
            return [
              { ...rest, from: through },
              { ...rest, id: id + 50_000, to: through },
            ]
          }),
        })),
      onCount: ({ id }: Move, counted: boolean) =>
        put(({ moves }) => ({ moves: moves.map((m) => (m.id === id ? { ...m, counted } : m)) })),
    },
  }
}
