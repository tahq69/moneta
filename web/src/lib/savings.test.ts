import { describe, expect, it } from 'vitest'

import { type Move, monthsOf, roundUp, shareSaved, sideOf, sumsOf, transferKind } from './savings'

// 1 is an everyday account, 2 and 3 are Anna's savings, 6 is Mia's.
const all = new Set<Move['from']>([2, 3, 6])
const anna = new Set<Move['from']>([2, 3])
const mia = new Set<Move['from']>([6])
const move = (from: Move['from'], to: Move['to'], amount: number, more: Partial<Move> = {}): Move => ({
  id: 0,
  date: '2026-03-05',
  amount,
  from,
  to,
  counted: true,
  ...more,
})

describe('transferKind', () => {
  it.each([
    ['checking', 'card', 'plain'],
    ['checking', 'savings', 'in'],
    ['investment', 'cash', 'out'],
    ['savings', 'investment', 'between'],
    ['checking', undefined, 'plain'],
    [undefined, 'savings', 'in'],
    ['savings', undefined, 'out'],
  ] as const)('%s to %s is %s', (from, to, kind) => {
    expect(transferKind(from && { type: from }, to && { type: to })).toBe(kind)
  })
})

describe('sideOf', () => {
  it('sees a move between savings only as a move', () => {
    expect(sideOf({ from: 2, to: 6 }, all, all)).toBe('between')
    expect(sideOf({ from: 2, to: 6 }, all, anna)).toBe('movedOut')
    expect(sideOf({ from: 2, to: 6 }, all, mia)).toBe('movedIn')
  })
  it('knows what was paid in and taken out', () => {
    expect(sideOf({ from: 1, to: 2 }, all, anna)).toBe('in')
    expect(sideOf({ from: 2, to: 'outside' }, all, anna)).toBe('out')
    expect(sideOf({ from: 1, to: 6 }, all, anna)).toBeUndefined()
  })
})

describe('sumsOf', () => {
  it('does not change when one person moves savings to another', () => {
    const moves = [move(1, 2, 100_00), move(2, 1, 30_00)]
    const before = sumsOf(moves, all, all)
    expect(before).toEqual({ in: 100_00, out: 30_00, movedIn: 0, movedOut: 0 })
    expect(sumsOf([...moves, move(2, 6, 500_00, { through: 1 })], all, all)).toEqual(before)
  })
  it('shows such a move to each person on its own', () => {
    expect(sumsOf([move(2, 6, 500_00)], all, anna)).toEqual({ in: 0, out: 0, movedIn: 0, movedOut: 500_00 })
  })
  it('leaves out what people do not want to count', () => {
    expect(sumsOf([move(1, 2, 100_00, { counted: false })], all, all).in).toBe(0)
  })
})

it('monthsOf puts every move into its month', () => {
  const months = monthsOf([move(1, 2, 100_00), move(1, 3, 50_00, { date: '2026-12-31' })], all, all)
  expect(months).toHaveLength(12)
  expect(months[2].in).toBe(100_00)
  expect(months[11].in).toBe(50_00)
})

it('shareSaved says nothing when more was taken out, or nothing came in', () => {
  expect(shareSaved({ in: 300_00, out: 100_00 }, 2000_00)).toBe(10)
  expect(shareSaved({ in: 100_00, out: 300_00 }, 2000_00)).toBeUndefined()
  expect(shareSaved({ in: 100_00, out: 0 }, 0)).toBeUndefined()
})

it('roundUp finds the next round amount', () => {
  expect([0, 90_00, 100_00, 140_00, 240_00, 260_00, 640_00].map(roundUp)).toEqual([
    0, 100_00, 100_00, 150_00, 250_00, 300_00, 800_00,
  ])
})
