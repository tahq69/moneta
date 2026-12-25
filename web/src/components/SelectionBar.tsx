import { ShapesIcon, TagIcon, XIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'

type Props = {
  /** How many payments are chosen. */
  count: number
  /** Chooses everything that is on the page. Missing: it is already. */
  onAll?: () => void
  /** Gets the button, for the list of categories to open at it. */
  onCategory: (button: HTMLElement) => void
  /** The list of categories is open. */
  sorting: boolean
  /** Gets the button, for the list of tags to open at it. */
  onTags: (button: HTMLElement) => void
  /** The list of tags is open. */
  tagging: boolean
  onClose: () => void
}

/** What can be done with several payments at once. It stays in sight while the list moves under it. */
export function SelectionBar({ count, onAll, onCategory, sorting, onTags, tagging, onClose }: Props) {
  const { t } = useTranslation()
  return (
    <section
      aria-label={t('transactions.several')}
      // Solid: it floats on glass, and glass on glass is grey soup.
      className="sticky bottom-24 z-10 -mx-2 flex animate-in flex-wrap items-center gap-x-2 gap-y-1 rounded-3xl bg-popover p-2 pl-5 text-popover-foreground shadow-lg ring-1 ring-foreground/10 duration-300 slide-in-from-bottom-4 fade-in-0 motion-reduce:animate-none md:bottom-6 dark:ring-foreground/25"
    >
      {/* On phones: the words and the cross, then the two buttons side by side, then choosing all. */}
      <p aria-live="polite" className="mr-auto tabular-nums max-md:basis-[calc(100%-3.5rem)]">
        {count ? t('transactions.severalCount', { count }) : t('transactions.severalHint')}
      </p>
      {onAll && (
        <Button type="button" variant="ghost" className="max-md:order-3 max-md:mr-auto max-md:-ml-4.5 max-md:basis-full max-md:justify-start" onClick={onAll}>
          {t('transactions.severalAll')}
        </Button>
      )}
      <Button
        type="button"
        disabled={count === 0}
        className="max-md:order-2 max-md:-ml-3 max-md:flex-1"
        aria-haspopup="dialog"
        aria-expanded={sorting}
        onClick={(e) => onCategory(e.currentTarget)}
      >
        <ShapesIcon aria-hidden />
        {t('transactions.category')}
      </Button>
      <Button
        type="button"
        disabled={count === 0}
        className="max-md:order-2 max-md:mr-1 max-md:flex-1"
        aria-haspopup="dialog"
        aria-expanded={tagging}
        onClick={(e) => onTags(e.currentTarget)}
      >
        <TagIcon aria-hidden />
        {t('settings.tags')}
      </Button>
      <Button type="button" variant="ghost" size="icon" aria-label={t('common.close')} onClick={onClose}>
        <XIcon aria-hidden className="size-5" />
      </Button>
    </section>
  )
}
