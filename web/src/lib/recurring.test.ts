import { describe, expect, it } from 'vitest'

import { type Due, perYear, periodsOf, stepDate, sumsOf, weeksOf } from '@/lib/recurring'

describe('stepDate', () => {
  it('goes by weeks and by months', () => {
    expect(stepDate('2026-11-26', 'week')).toBe('2026-12-03')
    expect(stepDate('2026-11-26', 'twoWeeks', 2)).toBe('2026-12-24')
    expect(stepDate('2026-11-26', 'month')).toBe('2026-12-26')
    expect(stepDate('2026-11-26', 'quarter')).toBe('2027-02-26')
    expect(stepDate('2026-11-26', 'year', -1)).toBe('2025-11-26')
  })
  it('takes the last day where a month is shorter, and comes back to its day', () => {
    expect(stepDate('2027-01-31', 'month')).toBe('2027-02-28')
    expect(stepDate('2027-01-31', 'month', 2)).toBe('2027-03-31')
  })
})

it('says what something costs in a year', () => {
  expect(perYear(11_99, 'month')).toBe(143_88)
  expect(perYear(46_00, 'quarter')).toBe(184_00)
  expect(perYear(15_00, 'week')).toBe(780_00)
})

describe('sumsOf', () => {
  const due = (more: Partial<Due>): Due => ({
    key: 'x',
    name: 'Rent',
    kind: 'out',
    date: '2026-11-10',
    amount: 100_00,
    about: false,
    state: 'due',
    ...more,
  })
  it('adds what was paid, and what is expected where nothing came yet', () => {
    const dues = [
      due({ state: 'paid', paid: { date: '2026-11-09', amount: 98_00 } }),
      due({ amount: 20_00 }),
      due({ amount: 5_00, state: 'late' }),
      due({ amount: 7_00, state: 'skipped' }),
      due({ kind: 'in', amount: 900_00 }),
    ]
    expect(sumsOf(dues, 'out')).toEqual({ paid: 98_00, open: 25_00, whole: 123_00 })
    expect(sumsOf(dues, 'in')).toEqual({ paid: 0, open: 900_00, whole: 900_00 })
  })
})

describe('periodsOf', () => {
  it('shows which periods have a payment, also when it came some days later', () => {
    const periods = periodsOf(['2026-07-26', '2026-08-28', '2026-10-26'], 'month')
    expect(periods).toEqual([
      { date: '2026-07-26', paid: true },
      { date: '2026-08-26', paid: true },
      { date: '2026-09-26', paid: false },
      { date: '2026-10-26', paid: true },
    ])
  })
  it('shows the last ones when there are many', () => {
    const days = Array.from({ length: 20 }, (_, i) => stepDate('2025-01-10', 'month', i))
    const periods = periodsOf(days, 'month')
    expect(periods).toHaveLength(12)
    expect(periods.at(-1)).toEqual({ date: '2026-08-10', paid: true })
  })
  it('has nothing to show without payments', () => {
    expect(periodsOf([], 'month')).toEqual([])
  })
})

it('puts a month into weeks that begin on Monday', () => {
  const weeks = weeksOf('2026-11')
  expect(weeks).toHaveLength(6)
  expect(weeks[0]).toEqual([undefined, undefined, undefined, undefined, undefined, undefined, '2026-11-01'])
  expect(weeks[5][0]).toBe('2026-11-30')
})
