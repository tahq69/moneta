import { useEffect, useRef, useState } from 'react'

import { useMoney } from './shared'

/** An amount that runs to its new value instead of jumping. */
export function Money({ cents }: { cents: number }) {
  const money = useMoney()
  const [shown, setShown] = useState(cents)
  const at = useRef(cents)
  useEffect(() => {
    const from = at.current
    const still = from === cents || matchMedia('(prefers-reduced-motion: reduce)').matches
    const start = performance.now()
    let frame = requestAnimationFrame(function step(now) {
      const t = still ? 1 : Math.min(1, Math.max(0, now - start) / 450)
      at.current = Math.round(from + (cents - from) * (1 - (1 - t) ** 3))
      setShown(at.current)
      if (t < 1) frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [cents])
  return <>{money(shown)}</>
}
