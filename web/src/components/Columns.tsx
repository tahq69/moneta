import type { ReactNode } from 'react'

type Props = {
  /** On the light: the numbers and what to do. */
  side: ReactNode
  /** On glass: the list. */
  children: ReactNode
  /** The glass takes the whole width, below the side. */
  wide?: boolean
  /** The side scrolls with the page: it may be higher than the window. */
  still?: boolean
}

/** A page in two columns, one after the other on phones. On a wide screen the list gets the room. */
export function Columns({ side, children, wide, still }: Props) {
  return (
    <div
      className={`grid gap-6 ${wide ? 'lg:gap-8' : 'lg:grid-cols-[minmax(0,min(37%,28rem))_minmax(0,1fr)] lg:gap-12'}`}
    >
      <div
        className={`flex min-w-0 flex-col items-start gap-6 pt-2 pl-1 lg:gap-8 lg:pt-8 lg:pl-0 ${wide || still ? '' : 'lg:sticky lg:top-8 lg:self-start'}`}
      >
        {side}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  )
}
