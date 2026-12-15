import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { FormSheet, SheetForm } from '@/components/FormSheet'
import { PackList } from '@/components/PackList'
import type { Category } from '@/lib/categories'
import { type Pack, pickAll, type Picks } from '@/lib/rules'

type Props = {
  packs: Pack[]
  categories: Category[]
  onAdd: (picks: Picks) => Promise<unknown>
}

/** Adds rules that come with Moneta, also long after the first run. */
export function PacksSheet({ open, onClose, ...form }: Props & { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <FormSheet open={open} onClose={onClose} title={t('rules.packs')}>
      <PacksForm {...form} />
    </FormSheet>
  )
}

function PacksForm({ packs, categories, onAdd }: Props) {
  const { t } = useTranslation()
  // What is new in a kind people already have is what they came for.
  const [picks, setPicks] = useState<Picks>(() => pickAll(packs.filter((pack) => pack.news)))
  const count = Object.keys(picks).length

  return (
    <SheetForm
      submit={count ? t('rules.addCount', { count }) : t('rules.add')}
      onSubmit={async () => {
        if (count === 0) throw new Error(t('rules.packNothing'))
        if (Object.values(picks).includes(undefined)) throw new Error(t('rules.packChoose'))
        await onAdd(picks)
      }}
    >
      <p className="text-muted-foreground">{t('rules.packsHint')}</p>
      <PackList packs={packs} picks={picks} onPicks={setPicks} categories={categories} />
    </SheetForm>
  )
}
