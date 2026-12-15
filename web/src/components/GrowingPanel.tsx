import { type ReactNode, useLayoutEffect, useRef } from 'react'

import { Panel } from '@/components/Panel'
import { reducedMotion } from '@/lib/motion'

type Place = { left: number; top: number; width: number; height: number }

/** The glass for pages that follow each other: it stays, and moves and grows to the place of the next page. */
export function GrowingPanel({ page, children }: { page: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const last = useRef<Place>(undefined)

  useLayoutEffect(() => {
    const around = box.current!
    const glass = around.firstElementChild as HTMLElement
    const place = (): Place => ({
      left: around.offsetLeft,
      top: around.offsetTop,
      width: glass.offsetWidth,
      height: glass.offsetHeight,
    })
    const from = last.current
    const to = place()
    const same = !from || (Object.keys(to) as (keyof Place)[]).every((key) => from[key] === to[key])
    if (!same && !reducedMotion()) {
      glass.animate(
        [
          {
            translate: `${from.left - to.left}px ${from.top - to.top}px`,
            width: `${from.width}px`,
            height: `${from.height}px`,
          },
          { translate: '0px 0px', width: `${to.width}px`, height: `${to.height}px` },
        ],
        { duration: 420, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
      )
    }
    // Follows every change, so that the next page starts from what was really there.
    const sizes = new ResizeObserver(() => (last.current = place()))
    sizes.observe(glass)
    return () => sizes.disconnect()
  }, [page])

  return (
    <div ref={box} className="min-w-0 self-start">
      <Panel className="overflow-clip">{children}</Panel>
    </div>
  )
}
