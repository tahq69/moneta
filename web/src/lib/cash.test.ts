import type { Account } from './accounts'
import { effectOf, walletsOf } from './cash'

const wallet = (change: Partial<Account> = {}): Account => ({
  id: 5,
  owner: 2,
  bank: '',
  type: 'cash',
  label: '',
  openingBalance: 80_00,
  balance: 80_00,
  archived: false,
  hasPayments: true,
  ...change,
})
const old = (amount: number, date = '2026-11-20', account = 5) => ({ id: 1, account, date, amount, own: true })

describe('walletsOf', () => {
  it('has only cash that is in use, the own one first', () => {
    const people = [{ id: 1, name: 'Anna', you: true }, { id: 2, name: 'Jānis' }]
    const accounts = [
      wallet(),
      wallet({ id: 6, owner: 1 }),
      wallet({ id: 7, archived: true }),
      wallet({ id: 8, type: 'card' }),
      wallet({ id: 9, owner: 'shared' }),
    ]
    expect(walletsOf(accounts, people).map((a) => a.id)).toEqual([6, 5, 9])
  })
})

describe('effectOf', () => {
  it('takes a payment out of the wallet, and puts money in', () => {
    expect(effectOf(wallet(), { date: '2026-11-20', amount: -8_50 })).toEqual({ kind: 'after', left: 71_50 })
    expect(effectOf(wallet(), { date: '2026-11-20', amount: 20_00 })).toEqual({ kind: 'after', left: 100_00 })
    expect(effectOf(wallet(), { date: '2026-11-20', amount: -90_00 }).left).toBe(-10_00)
  })

  it('counts a payment that is changed only once', () => {
    expect(effectOf(wallet(), { date: '2026-11-20', amount: -10_00 }, old(-8_50)).left).toBe(78_50)
    // It was paid from another wallet before.
    expect(effectOf(wallet(), { date: '2026-11-20', amount: -10_00 }, old(-8_50, '2026-11-20', 6)).left).toBe(70_00)
  })

  describe('after the cash was counted', () => {
    const counted = wallet({ balance: 15_00, counted: { date: '2026-11-20', difference: -25_00 } })

    it.each([
      ['2026-11-19', -25_00, 'part'],
      ['2026-11-20', -8_50, 'part'],
      ['2026-11-19', -25_01, 'before'], // more than what was missing
      ['2026-11-19', 5_00, 'before'],
    ])('leaves the wallet as it was counted: %s, %i', (date, amount, kind) => {
      expect(effectOf(counted, { date, amount })).toEqual({ kind, left: 15_00 })
    })

    it('goes on from there with later payments', () => {
      expect(effectOf(counted, { date: '2026-11-21', amount: -5_00 })).toEqual({ kind: 'after', left: 10_00 })
      // It moves to a day after the count, where it was not in the balance yet.
      expect(effectOf(counted, { date: '2026-11-21', amount: -5_00 }, old(-5_00, '2026-11-18')).left).toBe(10_00)
    })

    it('explains nothing when nothing was missing', () => {
      const right = wallet({ counted: { date: '2026-11-20', difference: 0 } })
      expect(effectOf(right, { date: '2026-11-20', amount: -1_00 }).kind).toBe('before')
    })
  })
})
