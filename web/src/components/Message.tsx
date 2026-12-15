import { cn } from 'cn'
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon } from 'lucide-react'
import type { ReactNode } from 'react'

const TONES = {
  positive: { icon: CircleCheckIcon, surface: 'bg-positive-soft', ink: 'text-positive' },
  warning: { icon: TriangleAlertIcon, surface: 'bg-warning-soft', ink: 'text-warning' },
  plain: { icon: InfoIcon, surface: 'bg-secondary', ink: '' },
}

type Props = { tone?: keyof typeof TONES; title: ReactNode; children?: ReactNode; className?: string }

/** Something to know about what is shown. A problem with a form is a FormError, news is a toast. */
export function Message({ tone = 'plain', title, children, className }: Props) {
  const { icon: Icon, surface, ink } = TONES[tone]
  return (
    <div className={cn('flex gap-3 rounded-2xl px-4 py-3', surface, className)}>
      <Icon aria-hidden className={cn('mt-0.5 size-5 shrink-0', ink)} />
      <div className="min-w-0 flex-1 text-pretty">
        <p className="font-medium">{title}</p>
        {children && <div className="mt-1 text-sm">{children}</div>}
      </div>
    </div>
  )
}
