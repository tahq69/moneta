import type { ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'

type Props = { pending: boolean; children: ReactNode; className?: string }

export function SubmitButton({ pending, children, className }: Props) {
  return (
    <Button type="submit" disabled={pending} className={className}>
      {pending && <Spinner aria-hidden />}
      {children}
    </Button>
  )
}
