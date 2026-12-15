import { ChevronRightIcon } from 'lucide-react'
import type { ReactNode } from 'react'

import { ListRow } from '@/components/ListRow'
import { Mark } from '@/components/Mark'

type Props = { icon: ReactNode; title: string; hint?: string; onClick: () => void }

/** One of a few ways to go on. */
export function ChoiceRow({ icon, title, hint, onClick }: Props) {
  return (
    <ListRow
      mark={<Mark>{icon}</Mark>}
      title={<span className="text-lg font-medium">{title}</span>}
      detail={hint}
      end={<ChevronRightIcon aria-hidden className="size-5" />}
      onClick={onClick}
    />
  )
}
