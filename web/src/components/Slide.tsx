import { cn } from 'cn'
import type { ComponentProps, CSSProperties } from 'react'

import type { Move } from '@/lib/usePages'

type Props = ComponentProps<'div'> & {
  move: Move
  /** Whose turn it is when several parts of a page come in one after another, from 0. */
  order?: number
}

/** A part of a page that slides in and out with it (see usePages). Give it the page as its `key`. */
export function Slide({ move: { way, leaving }, order = 0, className, ...props }: Props) {
  return (
    <div
      inert={leaving}
      style={{ '--way': way, '--order': order } as CSSProperties}
      className={cn(leaving ? 'step-out' : way && 'step-in', className)}
      {...props}
    />
  )
}
