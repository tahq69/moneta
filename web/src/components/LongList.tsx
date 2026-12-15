import { type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'

type Props<Item> = {
  items: Item[]
  /** How many are there at first, and how many more come with each press. */
  step?: number
  /** Returns a <li> with a key. */
  children: (item: Item) => ReactNode
}

/** A list that shows its beginning and the rest on demand. */
export function LongList<Item>({ items, step = 20, children }: Props<Item>) {
  const { t } = useTranslation()
  const [shown, setShown] = useState(step)
  const rest = items.length - shown
  return (
    <>
      <ul>{items.slice(0, shown).map(children)}</ul>
      {rest > 0 && (
        <Button type="button" variant="secondary" className="mt-4 self-start" onClick={() => setShown(shown + step)}>
          {t('common.showMore', { count: Math.min(rest, step) })}
        </Button>
      )}
    </>
  )
}
