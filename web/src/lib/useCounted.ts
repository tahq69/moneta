import { useLayoutEffect, useRef, useState } from 'react'

import { reducedMotion } from '@/lib/motion'

const QUICK = 250 // ms
const SLOW = 900 // ms

/** An amount that runs to its new value from what is shown now: slowly with another period, else quickly. */
export function useCounted(amount: number, period?: string) {
  const [counted, setCounted] = useState<number>()
  const shown = useRef(amount)
  const before = useRef(period)
  useLayoutEffect(() => {
    const from = shown.current
    const time = before.current === period ? QUICK : SLOW
    before.current = period
    const show = (value: number) => {
      shown.current = value
      setCounted(value === amount ? undefined : value)
    }
    if (from === amount || reducedMotion()) return show(amount)
    show(from)
    const start = performance.now()
    let frame = requestAnimationFrame(function step(now) {
      const left = (1 - Math.min(1, Math.max(0, now - start) / time)) ** 3
      show(Math.round(amount + (from - amount) * left))
      if (left) frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [amount, period])
  return counted ?? amount
}
