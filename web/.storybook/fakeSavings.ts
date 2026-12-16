import type { ChainHint, Move, SavingsYear } from '@/lib/savings'

// Invented savings of the family in fakeHousehold.ts: two pots of Anna (2, 3) and a policy of Mia (6).

type Row = [day: string, from: Move['from'], to: Move['to'], euros: number, more?: Partial<Move>]

const build = (year: number, rows: Row[]): Move[] =>
  rows
    .map(([day, from, to, euros, more], i) => ({
      id: year * 100 + i,
      date: `${year}-${day}`,
      amount: euros * 100,
      from,
      to,
      counted: true,
      ...more,
    }))
    .sort((a, b) => b.date.localeCompare(a.date))

const monthly = (months: number[], day: string, from: number, to: number, euros: number): Row[] =>
  months.map((month) => [`${String(month).padStart(2, '0')}-${day}`, from, to, euros])

const ALL = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]

const moves = build(2026, [
  ...monthly(ALL, '03', 1, 2, 100),
  ...monthly(ALL, '12', 1, 6, 40),
  ...monthly([1, 2, 3, 4, 5, 6, 8, 9, 10], '20', 4, 3, 50),
  ['03-18', 3, 6, 250, { through: 1 }],
  ['05-09', 'outside', 2, 500, { counted: false }],
  ['07-02', 3, 1, 600],
  ['10-14', 2, 1, 300],
  ['11-16', 2, 1, 400],
  ['11-18', 1, 6, 400],
])
const find = (day: string) => moves.find((m) => m.date === `2026-${day}`)!

/** Money left the pot of Anna, and the same amount came to the one of Mia two days later. */
export const hint: ChainHint = { id: 1, out: find('11-16'), in: find('11-18') }

/** Every kind of move: for a story about one of them. */
export const move = {
  in: find('11-03'),
  out: find('10-14'),
  through: find('03-18'),
  notCounted: find('05-09'),
}

const income = (euros: number, months: number[]) =>
  Array.from({ length: 12 }, (_, i) => (months.includes(i + 1) ? euros * 100 : 0))

export const savingsYears: SavingsYear[] = [
  { year: 2026, years: [2025, 2026], moves, income: income(2895, ALL), hints: [hint] },
  {
    year: 2025,
    years: [2025, 2026],
    moves: build(2025, [
      ...monthly([6, 7, 8, 9, 10, 11, 12], '03', 1, 2, 80),
      ...monthly([9, 10, 11, 12], '12', 1, 6, 40),
    ]),
    income: income(2740, [6, 7, 8, 9, 10, 11, 12]),
    hints: [],
  },
]

/** More was taken out than paid in. */
export const thinYear: SavingsYear = {
  year: 2026,
  years: [2026],
  moves: build(2026, [...monthly([1, 2, 3], '03', 1, 2, 60), ['05-20', 2, 1, 900], ['08-02', 3, 1, 350]]),
  income: income(2895, ALL),
  hints: [],
}

export const quietYear: SavingsYear = { year: 2026, years: [2026], moves: [], income: income(2895, ALL), hints: [] }
