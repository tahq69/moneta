import { daysOf, findTag, monthsBetween, nextColor, periodOf, readReportFilters, type Tag, tagsOn, tagsToOffer } from '@/lib/tags'

const tag = (id: number, name: string, more: Partial<Tag> = {}): Tag => ({ id, name, color: 1, payments: 0, rules: 0, ...more })
const manual = { source: 'manual' } as const

describe('tags', () => {
  it('give a new one the colour that is used least', () => {
    expect(nextColor([])).toBe(1)
    expect(nextColor([{ color: 1 }, { color: 2 }, { color: 4 }])).toBe(3)
    expect(nextColor([1, 2, 3, 4, 5, 6, 7, 8, 1].map((color) => ({ color })))).toBe(2)
  })

  it('are the same with other letters and spaces', () => {
    const tags = [tag(1, 'Ceļojums 2026'), tag(2, 'Car')]
    expect(findTag(tags, ' celojums  2026 ')?.id).toBe(1)
    expect(findTag(tags, 'Cars')).toBeUndefined()
  })

  it('are offered by name, archived ones only when they are looked for', () => {
    const tags = [tag(1, 'Vacation'), tag(2, 'Attic', { archived: true }), tag(3, 'Car')]
    const ids = (query: string, chosen: number[] = []) => tagsToOffer(tags, query, chosen, 'en').map((t) => t.id)
    expect(ids('')).toEqual([3, 1])
    expect(ids('', [2])).toEqual([3, 1, 2])
    expect(ids('att')).toEqual([2])
    expect(ids('a c')).toEqual([3, 1, 2])
  })

  it('tell apart what all payments have and what only some have', () => {
    const on = (...ids: number[]) => ({ tags: ids.map((id) => ({ id, by: manual })) })
    expect(tagsOn([on(1, 2), on(1), on(1, 3)])).toEqual({ all: [1], some: [2, 3] })
    expect(tagsOn([on(1), {}])).toEqual({ all: [], some: [1] })
    expect(tagsOn([])).toEqual({ all: [], some: [] })
  })
})

describe('the period of a report', () => {
  it('is a year or two days', () => {
    expect(daysOf('2026')).toEqual({ from: '2026-01-01', to: '2026-12-31' })
    expect(daysOf('2026-07-03..2026-07-16')).toEqual({ from: '2026-07-03', to: '2026-07-16' })
    expect(daysOf(periodOf('2026-07-16', '2026-07-03'))).toEqual({ from: '2026-07-03', to: '2026-07-16' })
  })

  it('is the whole time when it makes no sense', () => {
    for (const period of [undefined, '', '26', '2026-07-16..2026-07-03', '2026-07-03', '2026-13-01..2026-13-02', '2026-07-03..2026-07-16..x']) {
      expect(daysOf(period)).toBeUndefined()
    }
  })

  it('is read from the address, without what makes no sense', () => {
    expect(readReportFilters({ period: 2026, month: '2026-07', category: '5', other: 1 })).toEqual({
      period: '2026',
      month: '2026-07',
      category: 5,
    })
    expect(readReportFilters({ category: 'debts' })).toEqual({ category: 'debts' })
    expect(readReportFilters({ period: 'x', month: '2026-7', category: '-1' })).toEqual({})
  })

  it('has every month, also over the new year', () => {
    expect(monthsBetween('2025-11-30', '2026-02-01')).toEqual(['2025-11', '2025-12', '2026-01', '2026-02'])
    expect(monthsBetween('2026-07-03', '2026-07-16')).toEqual(['2026-07'])
  })
})
