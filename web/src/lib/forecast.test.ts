import { describe, expect, it } from 'vitest'

import {
  addDays,
  balancesOf,
  daysBetween,
  type Forecast,
  type ForecastEvent,
  lowest,
  partOfEvent,
  partsAhead,
  shortAccounts,
} from './forecast'

const event = (date: string, amount: number, more: Partial<ForecastEvent> = {}): ForecastEvent => ({
  key: `${date}/${amount}`,
  name: 'Something',
  kind: 'out',
  account: 1,
  date,
  amount,
  about: false,
  ...more,
})

const forecast: Forecast = {
  today: '2026-11-18',
  payday: '2026-12-03',
  until: '2026-12-02',
  start: 1300_00,
  free: 910_00,
  accounts: [
    { id: 1, balance: 1000_00, counted: true },
    { id: 4, balance: 300_00, counted: true },
    { id: 5, balance: 80_00, counted: false },
  ],
  events: [
    event('2026-11-18', 60_00, { category: 11, late: '2026-11-08' }),
    event('2026-11-20', 200_00, { debt: 3, account: 4 }),
    event('2026-11-21', 25_00, { kind: 'in' }),
    event('2026-11-22', 150_00, { account: 4, category: 10 }),
    event('2026-11-23', 100_00, { kind: 'move', to: 4 }),
    event('2026-11-24', 5_00, { kind: 'move', to: 2 }),
    event('2026-12-03', 1480_00, { kind: 'in', payday: true }),
    event('2026-12-04', 110_00),
  ],
}
const topOf = (category: number) => (category === 11 ? 10 : category)

describe('days', () => {
  it('go over the end of a month and of a year', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02')
    expect(daysBetween('2026-11-18', '2026-12-03')).toBe(15)
  })
})

describe('balancesOf', () => {
  it('begins with today, and takes what should be here by now', () => {
    const balances = balancesOf(forecast, 30)
    expect(balances).toHaveLength(31)
    expect(balances[0]).toBe(1240_00)
  })

  it('adds up to the last day', () => {
    expect(balancesOf(forecast, 30).at(-1)).toBe(1300_00 - 60_00 - 200_00 + 25_00 - 150_00 - 5_00 + 1480_00 - 110_00)
  })

  it('does not change with a move between two of the accounts, but each of them does', () => {
    const at = (only?: number) => balancesOf(forecast, 30, only).slice(4, 6)
    expect(at()).toEqual([915_00, 915_00])
    expect(at(1)).toEqual([965_00, 865_00])
    expect(at(4)).toEqual([-50_00, 50_00])
  })

  it('leaves out what is not counted, unless it is asked for', () => {
    expect(balancesOf(forecast, 1, 5)).toEqual([80_00, 80_00])
  })

  it('is as much as the free money the day before payday', () => {
    expect(balancesOf(forecast, 30)[daysBetween(forecast.today, forecast.until)]).toBe(910_00)
  })
})

describe('shortAccounts', () => {
  it('says since when and how much is missing at most', () => {
    expect(shortAccounts(forecast, 30)).toEqual([{ account: 4, from: '2026-11-22', low: { date: '2026-11-22', amount: -50_00 } }])
  })

  it('looks only as far as it is told, and not at what is not counted', () => {
    expect(shortAccounts(forecast, 3)).toEqual([])
    expect(shortAccounts({ ...forecast, accounts: [{ id: 5, balance: -1, counted: false }] }, 30)).toEqual([])
  })
})

it('finds the first of the lowest days', () => {
  expect(lowest([5, 2, 3, 2])).toEqual({ day: 1, amount: 2 })
})

describe('partsAhead', () => {
  const { whole, parts } = partsAhead(forecast, topOf)

  it('puts categories inside others together, and has debts and savings of their own', () => {
    expect(parts).toEqual([
      { category: 10, amount: 210_00 },
      { category: 'debts', amount: 200_00 },
      { category: 'savings', amount: 5_00 },
    ])
  })

  it('leaves what is free: what comes in before the payday helps, the payday itself does not', () => {
    expect(whole).toBe(1325_00)
    const free = whole - parts.reduce((sum, p) => sum + p.amount, 0)
    expect(free).toBe(balancesOf(forecast, 30)[14])
  })

  it('has a place for what has no category', () => {
    expect(partOfEvent(event('2026-11-20', 1_00), new Set([1]), topOf)).toBe('none')
    expect(partOfEvent(event('2026-11-20', 1_00, { kind: 'in' }), new Set([1]), topOf)).toBeUndefined()
  })
})
