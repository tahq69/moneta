import { defaultParseSearch, defaultStringifySearch } from '@tanstack/react-router'
import { changeLanguage, t } from 'i18next'

import '@/lib/i18n'
import { byDay, countFilters, foldParts, monthInWords, moveMonth, readFilters, ringOf, otherSide, toSearch } from '@/lib/transactions'

describe('monthInWords', () => {
  const month = (income: number, spent: number) => ({ income, spent, unsorted: 0, parts: [] })
  beforeAll(() => changeLanguage('en'))

  it('says what is left of the income', () => {
    expect(monthInWords(month(2930_00, 1708_00), t, 'en')).toMatchObject({
      whole: 2930_00,
      amount: 1708_00,
      note: '€1,222.00 left of €2,930.00',
      bad: false,
    })
  })

  it('warns only when more was spent than came in', () => {
    expect(monthInWords(month(100_00, 130_00), t, 'en')).toMatchObject({ bad: true, note: '€30.00 more than came in' })
    expect(monthInWords(month(0, 130_00), t, 'en').bad).toBe(false)
  })
})

describe('readFilters', () => {
  it('reads an address', () => {
    expect(readFilters({ month: '2026-11', account: 3, category: '12', kind: 'transfer', search: ' rent ' })).toEqual({
      month: '2026-11',
      account: [3],
      category: 12,
      kind: 'transfer',
      search: 'rent',
    })
    expect(readFilters({ amountFrom: 100, amountTo: '2500' })).toEqual({ amountFrom: 100, amountTo: 2500 })
    expect(readFilters({ amountFrom: -100, amountTo: 1.5 })).toEqual({})
    expect(readFilters({ kind: 'debt', debt: '2' })).toEqual({ kind: 'debt', debt: 2 })
    expect(readFilters({ month: 'all', series: 4 })).toEqual({ month: 'all', series: 4 })
    expect(readFilters({ month: 'all', category: 'none', search: 2026 })).toEqual({
      month: 'all',
      category: 'none',
      search: '2026',
    })
  })

  it('takes one account or several', () => {
    expect(readFilters({ account: ['1', 2, 'x', 2] })).toEqual({ account: [1, 2] })
    expect(readFilters({ account: [] })).toEqual({})
    const address = defaultStringifySearch(toSearch({ account: [1, 2] }))
    expect(readFilters(defaultParseSearch(address))).toEqual({ account: [1, 2] })
  })

  it('takes a whole year, which the router writes without quotes', () => {
    // The router reads `month=2025` as a number, and would write the text "2025" with quotes around it.
    expect(readFilters({ month: 2025 })).toEqual({ month: '2025' })
    expect(defaultStringifySearch(toSearch({ month: '2025', account: [3] }))).toBe('?month=2025&account=3')
    expect(toSearch({ month: '2025-11' })).toEqual({ month: '2025-11' })
    expect(readFilters({ month: 20255 })).toEqual({})
  })

  it('leaves out what makes no sense', () => {
    expect(readFilters({ month: '2026-13', account: -1, category: 'x', kind: 'up', search: '  ', more: 1 })).toEqual({})
  })
})

it('counts the filters without the month', () => {
  expect(countFilters({ month: '2026-11' })).toBe(0)
  expect(countFilters({ month: 'all', category: 'none', search: 'rent', account: undefined })).toBe(2)
})

it('keeps the payments of a day together', () => {
  const transactions = ['2026-11-03', '2026-11-03', '2026-11-01'].map((date, id) => ({ id, date, account: 1, amount: -1 }))
  expect(byDay(transactions).map((d) => [d.date, d.transactions.map((x) => x.id)])).toEqual([
    ['2026-11-03', [0, 1]],
    ['2026-11-01', [2]],
  ])
})

it('moves over the end of a year', () => {
  expect(moveMonth('2026-01', -1)).toBe('2025-12')
  expect(moveMonth('2026-12', 1)).toBe('2027-01')
})

describe('foldParts', () => {
  const part = (category: number | undefined) => ({ category, amount: 100 - (category ?? 50) })

  it('keeps all of them while there is room', () => {
    const parts = [1, 2, 3].map(part)
    expect(foldParts(parts, 2)).toEqual({ shown: parts, rest: [] })
  })

  it('always shows what has no category', () => {
    const parts = [1, 2, 3, 4, undefined].map(part)
    const { shown, rest } = foldParts(parts, 3)
    expect(shown.map((p) => p.category)).toEqual([1, 2, undefined])
    expect(rest.map((p) => p.category)).toEqual([3, 4])
  })
})

describe('ringOf', () => {
  it('leaves open what is left of the money that came in', () => {
    expect(ringOf([500, 250], 1000)).toEqual([
      { at: 0, size: 50 },
      { at: 50, size: 25 },
    ])
  })

  it('is full when more was spent', () => {
    expect(ringOf([300, 100], 200).at(-1)).toEqual({ at: 75, size: 25 })
  })

  it('is empty without payments', () => {
    expect(ringOf([], 0)).toEqual([])
  })
})

it('otherSide says what became of the payment in the other account', () => {
  expect(otherSide({ with: 'outside' })).toBe('outside')
  expect(otherSide({ with: 7 })).toBe('waiting')
  expect(otherSide({ with: 7, other: 204 })).toBe('joined')
  expect(otherSide({ with: 6, other: 206 }, true)).toBe('added')
})
