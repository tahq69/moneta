import { act, renderHook } from '@testing-library/react'

import { useTurn } from '@/lib/useTurn'

const motion = (reduced: boolean) => vi.stubGlobal('matchMedia', () => ({ matches: reduced }))
const open = () =>
  renderHook(({ month, value }) => useTurn(month, value), { initialProps: { month: '2026-11', value: 'eleven' } })

describe('useTurn', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('keeps the month people left until everything has come to rest', () => {
    motion(false)
    const { result, rerender } = open()
    expect(result.current).toEqual({ turns: 0, back: false, moving: false, leaving: undefined })
    rerender({ month: '2026-10', value: 'ten' })
    expect(result.current).toEqual({ turns: -1, back: true, moving: true, leaving: { month: '2026-11', value: 'eleven' } })
    rerender({ month: '2026-12', value: 'twelve' })
    expect(result.current).toEqual({ turns: 0, back: false, moving: true, leaving: { month: '2026-10', value: 'ten' } })
    act(() => void vi.runAllTimers())
    expect(result.current).toEqual({ turns: 0, back: false, moving: false, leaving: undefined })
  })

  it('lets a month leave as it was last', () => {
    motion(false)
    const { result, rerender } = open()
    rerender({ month: '2026-11', value: 'paid' })
    expect(result.current.moving).toBe(false)
    rerender({ month: '2026-12', value: 'twelve' })
    expect(result.current.leaving).toEqual({ month: '2026-11', value: 'paid' })
  })

  it('does not move for people who turned animations off', () => {
    motion(true)
    const { result, rerender } = open()
    rerender({ month: '2026-12', value: 'twelve' })
    expect(result.current).toEqual({ turns: 1, back: false, moving: false, leaving: undefined })
  })
})
