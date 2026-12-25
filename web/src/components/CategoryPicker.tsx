import { Combobox as ComboboxPrimitive } from '@base-ui/react'
import { SearchIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { FormSheet } from '@/components/FormSheet'
import { CategoryMark } from '@/components/Mark'
import {
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
} from '@/components/ui/combobox'
import { InputGroupAddon } from '@/components/ui/input-group'
import { type Category, type CategoryKind, categoryTree, type CategoryView, matchesCategory, useCategories } from '@/lib/categories'
import { useSheetElement } from '@/lib/sheet'
import { usePhone } from '@/lib/usePhone'

/** Only filters can choose 'all' and 'none'. */
export type CategoryChoice = number | 'none' | 'all'

type Props = {
  open: boolean
  onClose: () => void
  /** The button it belongs to: the list opens at it and gives the focus back. */
  anchor: HTMLElement | null
  categories: Category[]
  /** Ids of the last used ones, the newest first. */
  recent?: number[]
  value?: CategoryChoice
  onChoose: (category: CategoryChoice) => void
  /** Which kind comes first: income for money that came in. */
  first?: CategoryKind
  /** Only this kind. */
  only?: CategoryKind
  /** For filters: offers all categories and "No category yet" too. */
  filter?: boolean
  /** What gets the category. Phones show it, because the list covers the page. */
  about?: string
}

type Item = { id: CategoryChoice; view?: CategoryView; name: string }
type Group = { value: string; items: Item[] }

/**
 * Every place that asks for a category opens this. It is always wide enough for full names, and a page
 * with many rows needs only one of it. On phones it is a sheet.
 */
export function CategoryPicker(props: Props) {
  const { open, onClose, anchor, value, onChoose, about } = props
  const { t } = useTranslation()
  const phone = usePhone()
  const sheet = useSheetElement()
  const [query, setQuery] = useState('')
  const groups = useGroups(props)
  const shown = groups
    .map((group) => ({ ...group, items: group.items.filter((item) => matches(item, query)) }))
    // While people search, the last used ones would only be there twice.
    .filter((group) => group.items.length > 0 && !(query.trim() && group.value === 'recent'))

  const root = {
    items: groups,
    filteredItems: shown,
    value: value === undefined ? null : ({ id: value, name: '' } satisfies Item),
    isItemEqualToValue: (a: Item, b: Item) => a?.id === b?.id,
    itemToStringLabel: (item: Item) => item.name,
    inputValue: query,
    onInputValueChange: setQuery,
    autoHighlight: true,
    onValueChange: (item: Item | null) => {
      if (!item) return
      onChoose(item.id)
      close()
    },
  }
  function close() {
    onClose()
    setQuery('')
  }

  const search = (
    <ComboboxInput aria-label={t('categories.search')} placeholder={t('categories.search')} showTrigger={false}>
      <InputGroupAddon>
        <SearchIcon aria-hidden />
      </InputGroupAddon>
    </ComboboxInput>
  )
  const list = (className: string) => (
    <>
      {shown.length === 0 && <p className="px-4 py-6 text-center text-muted-foreground">{t('common.nothingFound')}</p>}
      <ComboboxList data-dense aria-label={t('categories.choose')} className={className}>
        {(group: Group) => (
          <ComboboxGroup key={group.value} items={group.items}>
            {group.value !== 'filter' && (
              <ComboboxLabel className="pt-3 text-sm">{t(`categories.groups.${group.value}`)}</ComboboxLabel>
            )}
            <ComboboxCollection>
              {(item: Item) => (
                <ComboboxItem key={item.id} value={item} className="gap-3 py-1.5 text-base md:text-sm">
                  {item.id !== 'all' && <CategoryMark category={item.view} />}
                  <span className="min-w-0 wrap-break-word">{item.name}</span>
                </ComboboxItem>
              )}
            </ComboboxCollection>
          </ComboboxGroup>
        )}
      </ComboboxList>
    </>
  )

  if (phone) {
    return (
      <FormSheet open={open} onClose={close} title={t('categories.choose')}>
        <Combobox {...root} inline open>
          <div className="flex min-h-0 flex-1 flex-col gap-2">
            {about && <p className="-mt-3 px-5 text-muted-foreground">{about}</p>}
            <div className="px-5">{search}</div>
            {/* As high as it gets, also while a search finds little: the field must not jump. */}
            <div className="h-[70svh]">{list('h-full max-h-none px-3 pb-6')}</div>
          </div>
        </Combobox>
      </FormSheet>
    )
  }
  return (
    <Combobox
      {...root}
      open={open}
      onOpenChange={(next, { event }) => {
        // The button closes it by itself; doing it here too would open it again.
        if (!next && !(event.target instanceof Node && anchor?.contains(event.target) && event.type !== 'keydown')) close()
      }}
    >
      {/* In a sheet the list must be a part of it: outside, it cannot be pressed. */}
      <ComboboxPrimitive.Portal container={sheet}>
        <ComboboxContent
          anchor={anchor}
          aria-label={t('categories.choose')}
          finalFocus={() => !isElsewhere(document.activeElement) && anchor}
          className="w-[max(24rem,var(--anchor-width))] min-w-0 data-[chips=true]:min-w-0 dark:ring-foreground/25"
        >
          {search}
          <ComboboxEmpty className="sr-only">{t('common.nothingFound')}</ComboboxEmpty>
          {list('max-h-[min(32rem,calc(var(--available-height)-3.5rem))]')}
        </ComboboxContent>
      </ComboboxPrimitive.Portal>
    </Combobox>
  )
}

/** People may already be in the next field while the list still fades out: then the focus stays there. */
const isElsewhere = (focused: Element | null) =>
  !!focused && focused !== document.body && !focused.closest('[data-slot=combobox-content]')

const matches = ({ view, name }: Item, query: string) =>
  view ? matchesCategory(view, query) : name.toLowerCase().includes(query.trim().toLowerCase())

function useGroups({ categories, recent = [], first = 'spending', only, filter }: Props): Group[] {
  const { t } = useTranslation()
  const views = useCategories(categories)
  return useMemo(() => {
    const itemsOf = (ids: number[]): Item[] =>
      ids.flatMap((id) => {
        const view = views.get(id)
        return view && (!only || view.kind === only) ? [{ id, view, name: view.path }] : []
      })
    const kinds = only ? [only] : first === 'income' ? (['income', 'spending'] as const) : (['spending', 'income'] as const)
    return [
      {
        value: 'filter',
        items: filter
          ? [
              { id: 'all' as const, name: t('transactions.allCategories') },
              { id: 'none' as const, name: t('transactions.noCategory') },
            ]
          : [],
      },
      { value: 'recent', items: itemsOf(recent) },
      ...kinds.map((kind) => ({ value: kind, items: itemsOf(categoryTree(categories, kind).map((c) => c.id)) })),
    ].filter((group) => group.items.length > 0)
  }, [categories, views, recent, first, only, filter, t])
}
