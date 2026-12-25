import { cn } from 'cn'
import { type CSSProperties, type MouseEvent, type ReactNode, useState } from 'react'

import { Button } from '@/components/ui/button'

type Props = {
  pressed: boolean
  onClick: () => void
  /** No surface while it is off, for pills that share one. */
  quiet?: boolean
  /** The language of the words, when it is not that of the page. */
  lang?: string
  className?: string
  children: ReactNode
}

/**
 * A switch between views and filters, on or off. Several of them stand next to each other in a `role="group"`.
 * A choice that is part of a form is a RadioList instead: it must not look like a button.
 * The colour spreads from the point that was pressed and draws back to it.
 */
export function TogglePill({ pressed, onClick, quiet, lang, className, children }: Props) {
  const [point, setPoint] = useState('50% 50%')

  function press(e: MouseEvent<HTMLButtonElement>) {
    const box = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - box.left
    const y = e.clientY - box.top
    // Keys and screen readers have no point on the pill: then it starts in the middle.
    const inside = e.detail > 0 && x >= 0 && y >= 0 && x <= box.width && y <= box.height
    setPoint(inside ? `${x}px ${y}px` : '50% 50%')
    onClick()
  }

  return (
    <Button
      type="button"
      lang={lang}
      variant={quiet ? 'ghost' : 'secondary'}
      aria-pressed={pressed}
      className={cn('relative active:not-aria-[haspopup]:translate-y-0', className)}
      onClick={press}
    >
      {children}
      {/* The same words in the colours of "on", cut to a growing circle: they change exactly at its edge. */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 flex items-center rounded-full [gap:inherit] [justify-content:inherit] [padding-inline:inherit] bg-primary text-primary-foreground [clip-path:circle(var(--spread)_at_var(--point))] transition-[--spread] duration-250 ease-out motion-reduce:transition-none"
        style={{ '--spread': pressed ? '150%' : '0%', '--point': point } as CSSProperties}
      >
        {children}
      </span>
    </Button>
  )
}
