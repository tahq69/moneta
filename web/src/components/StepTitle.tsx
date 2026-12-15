import { type ReactNode, useEffect, useRef } from 'react'

import { Slide } from '@/components/Slide'
import type { Move } from '@/lib/usePages'

type Props = {
  /** Names the page: when it changes, the new title slides in and gets the focus. */
  page: string
  move: Move
  title: string
  text?: ReactNode
  /** h1 where the title is that of the whole screen. */
  as?: 'h1' | 'h2'
}

/** The big words of a page that follows another one. Stands on the light, beside the glass. */
export function StepTitle({ page, move, title, text, as: Heading = 'h2' }: Props) {
  const heading = useRef<HTMLHeadingElement>(null)
  const shown = useRef(page)

  // Takes keyboards and screen readers to the new page.
  useEffect(() => {
    if (shown.current === page) return
    shown.current = page
    heading.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [page])

  return (
    <div>
      <Slide key={`${page}-title`} move={move}>
        <Heading
          ref={heading}
          tabIndex={-1}
          className="text-4xl font-light tracking-tight text-balance wrap-break-word outline-none md:text-5xl"
        >
          {title}
        </Heading>
      </Slide>
      {text && (
        <Slide key={`${page}-text`} move={move} order={1} className="mt-4 max-w-md text-lg text-pretty text-muted-foreground">
          {text}
        </Slide>
      )}
    </div>
  )
}
