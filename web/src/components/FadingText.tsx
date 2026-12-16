import { cn } from 'cn'
import { useEffect, useState } from 'react'

import { reducedMotion } from '@/lib/motion'

const FADE = 250 // ms

type Props = {
  text: string
  className?: string
  /** It stands on the lower edge of its place, and not under the upper one. */
  end?: boolean
}

/**
 * A text that changes softly: the old one fades out while the new one fades in at the same place. It takes no
 * room of its own, so what is around it must leave some.
 */
export function FadingText({ text, className, end }: Props) {
  const [layers, setLayers] = useState([{ id: 0, text, className }])
  const top = layers.at(-1)!
  if (top.text !== text) {
    // Two old ones at most: people move over a chart faster than texts fade.
    setLayers([...(reducedMotion() ? [] : layers.slice(-2)), { id: top.id + 1, text, className }])
  }
  useEffect(() => {
    if (layers.length === 1) return
    const timer = setTimeout(() => setLayers((all) => all.slice(-1)), FADE)
    return () => clearTimeout(timer)
  }, [layers])

  return (
    <div className="relative">
      {layers.map((layer) => (
        <p
          key={layer.id}
          aria-hidden={layer !== top || undefined}
          // The old one is mostly gone when the new one comes: two texts on each other cannot be read.
          style={layer === top ? { transitionDuration: `${FADE}ms`, transitionDelay: '60ms' } : { transitionDuration: '120ms' }}
          className={cn(
            'absolute inset-x-0 text-balance wrap-break-word transition-opacity ease-out motion-reduce:transition-none',
            end ? 'bottom-0' : 'top-0',
            layer === top ? ['opacity-100', layer.id > 0 && 'starting:opacity-0'] : 'opacity-0',
            layer === top ? className : layer.className,
          )}
        >
          {layer.text}
        </p>
      ))}
    </div>
  )
}
