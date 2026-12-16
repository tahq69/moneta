import { cn } from 'cn'
import type { ReactNode } from 'react'

type Props = {
  /** A picture at the start, such as PersonMark. */
  mark?: ReactNode
  title: ReactNode
  detail?: ReactNode
  end?: ReactNode
  /** Without it the line only shows something. */
  onClick?: () => void
  /** For a line that can be chosen, such as one that filters what is below. */
  pressed?: boolean
  /** For a line that opens more below it. */
  expanded?: boolean
  /** For a line that does not count. Its detail still says so in words: grey alone tells nothing. */
  faint?: boolean
}

const line = '-mx-3 flex min-h-14 w-[calc(100%+1.5rem)] items-center gap-4 rounded-2xl px-3 py-2 text-left'

/** A line of a list. The whole line can be pressed to open what it shows. */
export function ListRow({ mark, title, detail, end, onClick, pressed, expanded, faint }: Props) {
  const look = cn(line, faint && 'text-faint-foreground')
  const content = (
    <>
      {mark}
      <span className="min-w-0 flex-1 wrap-break-word">
        <span className="block">{title}</span>
        {detail && <span className={cn('block text-sm', !faint && 'text-muted-foreground')}>{detail}</span>}
      </span>
      {end && <span className="shrink-0 tabular-nums">{end}</span>}
    </>
  )
  if (!onClick) return <div className={look}>{content}</div>
  return (
    <button
      type="button"
      aria-expanded={expanded}
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        look,
        'outline-none transition-colors hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring aria-pressed:bg-secondary',
      )}
    >
      {content}
    </button>
  )
}
