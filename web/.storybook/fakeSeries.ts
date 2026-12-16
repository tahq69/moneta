import type { SeriesFields } from '@/lib/recurring'
import type { Condition, Rule } from '@/lib/rules'
import { moveMonth, type Transaction } from '@/lib/transactions'

import { category, SERIES_OF } from './fakeTransactions'

// Invented recurring payments of the family in fakeHousehold.ts, the rules that find them, and their payments from
// before the months that fakeTransactions.ts has.

/** A day in the middle of the month: some are paid, some are not, and one is late. */
export const MID_MONTH = '2026-11-18'

/** What the family decided. Everything else is worked out from the payments by useFakeSeries. */
export type FakeSeries = SeriesFields & {
  id: number
  ended?: string
  /** Days on which it was due and people said "not this time". */
  skipped?: string[]
  /** People answered a note about the payments until this day. */
  answered?: string
}

type More = Partial<Omit<FakeSeries, 'id' | 'name' | 'next' | 'amount'>>
const one = (id: number, name: string, next: string, amount: number, more: More = {}): FakeSeries => ({
  id,
  name,
  next,
  amount,
  kind: 'out',
  every: 'month',
  varies: false,
  account: 1,
  ...more,
})

export const series: FakeSeries[] = [
  one(1, 'Rent', '2026-12-10', 520_00),
  one(2, 'Electricity', '2026-12-02', 58_00, { varies: true }),
  one(3, 'Water and heating', '2026-12-02', 74_00, { varies: true }),
  one(4, 'Internet', '2026-12-24', 19_99),
  one(5, 'Streamly', '2026-12-26', 9_99, { account: 7 }),
  one(6, 'Bus ticket', '2026-12-05', 25_00),
  one(7, 'Kindergarten', '2026-12-04', 110_00),
  one(8, 'Car insurance', '2027-02-11', 46_00, { every: 'quarter', account: 4 }),
  one(9, 'Home insurance', '2027-03-14', 138_00, { every: 'year' }),
  one(10, 'Fit Club', '2026-12-12', 29_90, { account: 4 }),
  one(11, 'Garage', '2026-12-28', 35_00, { account: 4 }),
  one(12, 'Music school of Mia', '2026-12-08', 60_00),
  one(13, 'Salary of Anna', '2026-12-03', 1480_00, { kind: 'in', payday: true }),
  one(14, 'Salary of Jānis', '2026-12-10', 1390_00, { kind: 'in', account: 4 }),
  one(15, 'Child benefit', '2026-12-15', 25_00, { kind: 'in' }),
  one(16, 'To savings for the car', '2026-12-03', 100_00, { kind: 'move' }),
  one(17, 'Swimming lessons', '2026-06-18', 28_00, { ended: '2026-05-31' }),
]

const called = (words: string, place: 'who' | 'description' = 'who'): Condition => ({ kind: 'text', place, fit: 'contains', words: [words] })

/** Found by its name in statements. The internet changed its name once, so it has two. */
export const seriesRules: Rule[] = [
  ...Object.entries(SERIES_OF).map(([words, to]) => ({
    id: 20 + to,
    series: to,
    conditions: to === 16 ? [called(words, 'description'), { kind: 'direction' as const, direction: 'out' as const }] : [called(words)],
  })),
  { id: 40, series: 4, conditions: [called('QN Telecom')] },
].map((rule) => ({ on: true, payments: 0, ...rule }))

// ---- Payments from before ----

type Line = {
  who: string
  what: string
  account?: number
  day: number
  /** The month of the first one, and cents by month. 0: nothing came. */
  from: string
  cents: number[]
  category?: string
  to?: number
  /** The rule, when it is not the first one. */
  rule?: number
  transfer?: number
}
const same = (cents: number, times: number) => Array.from({ length: times }, () => cents)

const lines: Line[] = [
  { who: 'Parkside Flats', what: 'Rent', day: 10, from: '2025-12', cents: [...same(-495_00, 4), ...same(-520_00, 6)], category: 'Rent / mortgage', to: 1 },
  { who: 'Harbour Energy', what: 'Electricity', day: 2, from: '2025-12', cents: [-71_40, -83_95, -78_12, -66_30, -54_72, -47_18, -39_90, -36_44, -38_07, -42_65], category: 'Utilities', to: 2 },
  { who: 'Blue Water', what: 'Water and heating', day: 2, from: '2025-12', cents: [-118_20, -131_74, -126_05, -97_60, -71_33, -38_42, -31_16, -30_80, -31_95, -34_27, -52_61], category: 'Utilities', to: 3 },
  { who: 'QN Telecom', what: 'Internet', day: 24, from: '2025-12', cents: same(-17_99, 7), category: 'Internet', to: 4, rule: 40 },
  { who: 'Quick Net', what: 'Internet', day: 24, from: '2026-07', cents: same(-19_99, 3), category: 'Internet', to: 4 },
  { who: 'Streamly', what: 'Monthly plan', account: 7, day: 26, from: '2026-02', cents: same(-9_99, 9), category: 'Subscriptions', to: 5 },
  { who: 'City Transport', what: 'Monthly ticket', day: 5, from: '2025-12', cents: same(-25_00, 11), category: 'Public transport', to: 6 },
  { who: 'Sunny Days Kindergarten', what: 'Kindergarten', day: 4, from: '2025-12', cents: [...same(-110_00, 7), 0, ...same(-110_00, 3)], category: 'Children', to: 7 },
  { who: 'Steady Insurance', what: 'Car policy', account: 4, day: 11, from: '2026-02', cents: [-46_00, 0, 0, -46_00, 0, 0, -46_00], category: 'Insurance', to: 8 },
  { who: 'Safe Roof Insurance', what: 'Policy of the flat', day: 14, from: '2025-03', cents: [-129_00, ...same(0, 11), -138_00], category: 'Insurance', to: 9 },
  { who: 'Fit Club', what: 'Membership', account: 4, day: 12, from: '2025-12', cents: same(-29_90, 9), category: 'Entertainment', to: 10 },
  { who: 'Garages Riverside', what: 'Garage 14', account: 4, day: 28, from: '2025-12', cents: same(-35_00, 11), category: 'Transport', to: 11 },
  { who: 'Music School No 3', what: 'Piano, Mia', day: 8, from: '2026-02', cents: same(-60_00, 9), category: 'Children', to: 12 },
  { who: 'Northwind Ltd', what: 'Salary', day: 4, from: '2025-12', cents: [...same(1400_00, 2), ...same(1480_00, 8)], category: 'Salary', to: 13 },
  { who: 'Riverside Works', what: 'Salary', account: 4, day: 10, from: '2025-12', cents: same(1390_00, 10), category: 'Salary', to: 14 },
  { who: 'State Social Agency', what: 'Child benefit', day: 15, from: '2025-12', cents: same(25_00, 11), category: 'Benefits', to: 15 },
  { who: 'Anna', what: 'To savings, car', day: 3, from: '2025-12', cents: same(-100_00, 10), to: 16, transfer: 2 },
  { who: 'Dolphin Pool', what: 'Lessons, Mia', day: 18, from: '2025-12', cents: same(-28_00, 6), category: 'Children', to: 17 },
  // Nobody said yet that these are recurring.
  { who: 'Northern Mobile', what: 'Invoice', account: 4, day: 24, from: '2026-05', cents: [-13_20, -17_85, -14_10, -19_60, -13_95, -16_40], category: 'Phone' },
  { who: 'Cloud Attic', what: 'Storage 100 GB', account: 7, day: 9, from: '2026-07', cents: same(-2_99, 5), category: 'Subscriptions' },
]

/** The family chose the category of these by hand each time: a rule could do it. They come on no regular day. */
const byHand: [date: string, who: string, cents: number][] = [
  ['2026-08-02', 'Garden Café', -11_80],
  ['2026-08-12', 'Bakery on the Square', -6_20],
  ['2026-08-29', 'Garden Café', -17_40],
  ['2026-09-01', 'Bakery on the Square', -3_90],
  ['2026-09-19', 'Garden Café', -9_50],
  ['2026-09-24', 'Bakery on the Square', -5_10],
]

/** Only the pages of recurring payments and the suggestions of rules look this far back. */
export const olderPayments: Transaction[] = lines
  .flatMap(({ who, what, account = 1, day, from, cents, category: name, to, rule, transfer }) =>
    cents.flatMap((amount, i): Omit<Transaction, 'id'>[] => {
      if (!amount) return []
      return [
        {
          account,
          date: `${moveMonth(from, i)}-${String(day).padStart(2, '0')}`,
          who,
          description: who === 'Northern Mobile' ? `${what} ${4102 + i * 61}` : what,
          amount,
          file: 'statement-older.csv',
          by: { source: 'manual' },
          ...(transfer ? { transfer: { with: transfer } } : { category: name && category(name) }),
          ...(to && { series: to, seriesBy: { source: 'rule', id: rule ?? 20 + to, rule: transfer ? what : who } }),
        } as Omit<Transaction, 'id'>,
      ]
    }),
  )
  .concat(
    byHand.map(([date, who, amount]) => ({
      account: 7,
      date,
      who,
      description: 'Card payment',
      amount,
      file: 'statement-older.csv',
      category: category('Cafes and restaurants'),
      by: { source: 'manual' },
    })),
  )
  .map((payment, i) => ({ id: 5001 + i, ...payment }))
