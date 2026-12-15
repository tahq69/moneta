import type { ComponentProps } from 'react'
import { cn } from 'cn'

/** The sheet of glass that holds a page's content. One per page; divide it with space and headings, not boxes. */
export function Panel({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('glass rounded-3xl p-5 md:p-8', className)} {...props} />
}
