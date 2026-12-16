import { expect, it } from 'vitest'

import { type Attention, byWeight } from './dashboard'

it('puts missing money first and what only saves work last', () => {
  const items: Attention[] = [
    { kind: 'rules', count: 1 },
    { kind: 'unsorted', count: 6 },
    { kind: 'late', name: 'Piano', date: '2026-11-08' },
    { kind: 'below', account: 4, from: '2026-11-18', low: { date: '2026-11-28', amount: -100 } },
    { kind: 'late', name: 'Garage', date: '2026-11-10' },
  ]
  const names = byWeight(items).map((item) => (item.kind === 'late' ? item.name : item.kind))
  expect(names).toEqual(['below', 'Piano', 'Garage', 'unsorted', 'rules'])
})
