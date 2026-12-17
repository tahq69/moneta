import { describe, expect, it } from 'vitest'

import { fill, jointParts, savingsParts } from './tax'

describe('fill', () => {
  it('cuts off what is over the limit', () => {
    const parts = jointParts({ sums: { donation: 50_00, health: 322_00, learning: 100_00 }, earlier: 340_00 })
    expect(fill(parts, 600_00).map(({ amount }) => amount)).toEqual([50_00, 340_00, 210_00])
  })
  it('leaves out what is empty or came back', () => {
    expect(fill(jointParts({ sums: { health: -20_00, learning: 80_00 }, earlier: 0 }), 600_00).map((p) => p.amount)).toEqual([80_00])
    expect(fill(savingsParts({ sums: {} }), 4000_00)).toEqual([])
  })
})
