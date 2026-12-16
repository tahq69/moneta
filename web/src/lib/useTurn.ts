import { useEffect, useState } from 'react'

import { reducedMotion } from '@/lib/motion'

const TURN = 1200 // ms: everything that moves with the month has come to rest

/**
 * Another month was chosen: which way people went, and what the month they left had, so that it can leave while
 * the new one comes. Give both months their name as `key`: who turns back at once gets the old one back.
 */
export function useTurn<Value = undefined>(month: string, value?: Value) {
  const [state, set] = useState<{
    month: string
    value?: Value
    /** Whole turns since the page was opened: on is 1 more, back is 1 less. */
    turns: number
    back: boolean
    moving: boolean
    leaving?: { month: string; value: Value }
  }>({ month, value, turns: 0, back: false, moving: false })

  if (state.month !== month) {
    const back = month < state.month
    const still = reducedMotion()
    set({
      month,
      value,
      turns: state.turns + (back ? -1 : 1),
      back,
      moving: !still,
      leaving: still ? undefined : { month: state.month, value: state.value as Value },
    })
  } else if (state.value !== value) {
    set({ ...state, value })
  }

  useEffect(() => {
    if (!state.moving) return
    const timer = setTimeout(() => set((old) => ({ ...old, moving: false, leaving: undefined })), TURN)
    return () => clearTimeout(timer)
  }, [state.month, state.moving])

  return { turns: state.turns, back: state.back, moving: state.moving, leaving: state.leaving }
}
