import { PlusIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useCategoryActions, useCategoryList } from '@/api/categories'
import { CategorySheet } from '@/components/CategorySheet'
import { ListRow } from '@/components/ListRow'
import { LoadFailed } from '@/components/LoadFailed'
import { CategoryMark } from '@/components/Mark'
import { PanelSection } from '@/components/PanelSection'
import { SortableList } from '@/components/SortableList'
import { TogglePill } from '@/components/TogglePill'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  besideOf,
  type Category,
  type CategoryFields,
  type CategoryKind,
  categoryName,
  moveCategory,
  useCategories,
} from '@/lib/categories'

type Actions = {
  onSave: (fields: CategoryFields, category?: Category) => Promise<unknown>
  /** The category goes to another place among those beside it, from 0. */
  onMove: (category: Category, to: number) => Promise<unknown>
  /** What used it goes to another category. Without `to` nothing used it. */
  onDelete: (category: Category, to?: number) => Promise<unknown>
}
type Props = Actions & {
  /** Undefined while they are being loaded. */
  categories?: Category[]
  error?: string
  onRetry: () => void
}

/** The categories of the household on the server. */
export function Categories() {
  const list = useCategoryList()
  const { save, move, remove } = useCategoryActions()
  return (
    <CategoriesPage
      categories={list.data?.categories}
      error={list.error?.message}
      onRetry={() => void list.refetch()}
      onSave={save}
      onMove={move}
      onDelete={remove}
    />
  )
}

export function CategoriesPage({ categories, error, onRetry, ...actions }: Props) {
  const { t } = useTranslation()
  return (
    <PanelSection title={t('settings.categories')} description={t('categories.description')}>
      {error ? (
        <LoadFailed message={error} onRetry={onRetry} />
      ) : categories ? (
        <CategoryList categories={categories} {...actions} />
      ) : (
        <div role="status" aria-label={t('app.loading')} className="flex max-w-xl flex-col gap-4">
          {['w-40', 'w-32', 'w-48', 'w-36', 'w-44'].map((width) => (
            <div key={width} className="flex items-center gap-4">
              <Skeleton className="size-10 rounded-full" />
              <Skeleton className={`h-5 ${width}`} />
            </div>
          ))}
        </div>
      )}
    </PanelSection>
  )
}

function CategoryList({ categories, onSave, onMove, onDelete }: Actions & { categories: Category[] }) {
  const { t, i18n } = useTranslation()
  const [kind, setKind] = useState<CategoryKind>('spending')
  const views = useCategories(categories)
  // The order people just chose shows while it is being saved.
  const [moved, setMoved] = useState<Category[]>()
  const shown = moved ?? categories
  // The category stays while the sheet slides out, and every opening starts afresh.
  const [sheet, setSheet] = useState<{ open: boolean; category?: Category; time: number }>({ open: false, time: 0 })
  const show = (category?: Category) => setSheet((s) => ({ open: true, category, time: s.time + 1 }))
  const close = () => setSheet((s) => ({ ...s, open: false }))

  const uses = ({ payments, rules }: Category) =>
    [payments && t('categories.payments', { count: payments }), rules && t('categories.rules', { count: rules })]
      .filter(Boolean)
      .join(' · ')
  const unused = ({ id }: Category) =>
    categories.some(({ parent }) => parent === id) ? undefined : t('categories.unused')

  async function place(category: Category, to: number) {
    setMoved(moveCategory(shown, category, to))
    try {
      await onMove(category, to)
    } catch (problem) {
      toast.error((problem as Error).message)
    } finally {
      setMoved(undefined)
    }
  }
  const nameOf = (category: Category) => categoryName(category, i18n.language)
  const row = (category: Category) => (
    <ListRow
      mark={<CategoryMark category={views.get(category.id)} />}
      title={nameOf(category)}
      detail={uses(category) || unused(category)}
      onClick={() => show(category)}
    />
  )
  const list = (parent?: number) => {
    const items = besideOf(shown, kind, parent)
    return (
      <SortableList
        items={items}
        nameOf={nameOf}
        onMove={(from, to) => void place(items[from], to)}
        inside={parent === undefined ? ({ id }) => <div className="pl-10">{list(id)}</div> : undefined}
      >
        {row}
      </SortableList>
    )
  }

  async function remove(category: Category, to?: number) {
    const name = categoryName(category, i18n.language)
    try {
      await onDelete(category, to)
    } catch (problem) {
      if (to !== undefined) throw problem // the form shows it
      toast.error((problem as Error).message)
      return
    }
    close()
    toast.success(
      to === undefined
        ? t('categories.deleted', { name })
        : t('categories.moved', { name, to: views.get(to)?.path }),
    )
  }

  return (
    <div className="max-w-xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label={t('categories.kind')} className="flex gap-2">
          {(['spending', 'income'] as const).map((value) => (
            <TogglePill key={value} pressed={kind === value} onClick={() => setKind(value)}>
              {t(`categories.groups.${value}`)}
            </TogglePill>
          ))}
        </div>
        <Button onClick={() => show()}>
          <PlusIcon aria-hidden />
          {t('categories.add')}
        </Button>
      </div>
      {list()}
      <CategorySheet
        key={sheet.time}
        open={sheet.open}
        onClose={close}
        categories={categories}
        category={sheet.category}
        kind={kind}
        onSave={async (fields) => {
          await onSave(fields, sheet.category)
          close()
          setKind(fields.kind)
          toast.success(t('categories.saved', { name: categoryName(fields, i18n.language) }))
        }}
        onDelete={remove}
      />
    </div>
  )
}
