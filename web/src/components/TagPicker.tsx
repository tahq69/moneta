import { Combobox as ComboboxPrimitive } from '@base-ui/react'
import { MinusIcon, PlusIcon, SearchIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { FormSheet } from '@/components/FormSheet'
import { Mark, TagMark } from '@/components/Mark'
import { Button } from '@/components/ui/button'
import { Combobox, ComboboxContent, ComboboxInput, ComboboxItem, ComboboxList } from '@/components/ui/combobox'
import { InputGroupAddon } from '@/components/ui/input-group'
import { useSheetElement } from '@/lib/sheet'
import { findTag, type Tag, tagsToOffer } from '@/lib/tags'
import { usePhone } from '@/lib/usePhone'

type Props = {
  open: boolean
  onClose: () => void
  /** The button it belongs to: the list opens at it and gives the focus back. */
  anchor: HTMLElement | null
  tags: Tag[]
  /** Ids of the chosen ones. */
  value: number[]
  /** For several payments: ids that only some of them have. Pressing one gives it to all. */
  some?: number[]
  onToggle: (tag: number, on: boolean) => void
  /** Makes a tag with this name and chooses it. */
  onCreate: (name: string) => void
  /** What gets the tags. Phones show it, because the list covers the page. */
  about?: string
}

type Item = { id: number | 'new'; name: string; tag?: Tag }

const isSame = (a: Item, b: Item) => a?.id === b?.id
const NONE: number[] = []

/**
 * Every place that asks for tags opens this. It stays open, because a payment can have several. What people type
 * and is not there yet can be made at once. On phones it is a sheet.
 */
export function TagPicker(props: Props) {
  const { open, onClose, anchor, tags, value, some = NONE, onToggle, onCreate, about } = props
  const { t, i18n } = useTranslation()
  const phone = usePhone()
  const sheet = useSheetElement()
  const [query, setQuery] = useState('')
  const name = query.trim()
  const items = useMemo(() => {
    const found = tagsToOffer(tags, name, [...value, ...some], i18n.language).map((tag): Item => ({ id: tag.id, name: tag.name, tag }))
    return name && !findTag(tags, name) ? [...found, { id: 'new' as const, name }] : found
  }, [tags, name, value, some, i18n.language])
  const chosen = value.map((id): Item => ({ id, name: '' }))

  function close() {
    onClose()
    setQuery('')
  }
  const root = {
    multiple: true as const,
    items,
    filteredItems: items,
    value: chosen,
    isItemEqualToValue: isSame,
    itemToStringLabel: (item: Item) => item.name,
    inputValue: query,
    onInputValueChange: setQuery,
    autoHighlight: true,
    onValueChange: (next: Item[]) => {
      const added = next.find((item) => !chosen.some((old) => isSame(old, item)))
      const gone = chosen.find((old) => !next.some((item) => isSame(old, item)))
      if (added?.id === 'new') onCreate(added.name)
      else if (added) onToggle(added.id as number, true)
      else if (gone) onToggle(gone.id as number, false)
      setQuery('')
    },
  }

  const search = (
    <ComboboxInput aria-label={t('tags.search')} placeholder={t('tags.search')} maxLength={40} showTrigger={false}>
      <InputGroupAddon>
        <SearchIcon aria-hidden />
      </InputGroupAddon>
    </ComboboxInput>
  )
  const list = (className: string) => (
    <>
      {items.length === 0 && <p className="px-4 py-6 text-center text-pretty text-muted-foreground">{t('tags.noneToChoose')}</p>}
      <ComboboxList aria-label={t('tags.choose')} className={className}>
        {(item: Item) => {
          const onSome = some.some((id) => id === item.id)
          return (
            <ComboboxItem key={item.id} value={item} className="gap-3 py-1.5 text-base md:text-sm">
              {item.tag ? (
                <TagMark tag={item.tag} />
              ) : (
                <Mark>
                  <PlusIcon strokeWidth={1.5} />
                </Mark>
              )}
              <span className="min-w-0 flex-1 wrap-anywhere">
                {item.tag ? item.name : t('tags.create', { name: item.name })}
                {(onSome || item.tag?.archived) && (
                  <span className="block text-sm text-muted-foreground">{t(onSome ? 'tags.onSome' : 'tags.archived')}</span>
                )}
              </span>
              {onSome && <MinusIcon aria-hidden className="absolute right-2" />}
            </ComboboxItem>
          )
        }}
      </ComboboxList>
    </>
  )

  if (phone) {
    return (
      <FormSheet open={open} onClose={close} title={t('tags.choose')}>
        <Combobox {...root} inline open>
          <div className="flex min-h-0 flex-1 flex-col gap-2">
            {about && <p className="-mt-3 px-5 text-muted-foreground">{about}</p>}
            <div className="px-5">{search}</div>
            {/* As high as it gets, also while a search finds little: the field must not jump. */}
            <div className="h-[50svh]">{list('h-full max-h-none px-3 pb-6')}</div>
            <div className="border-t px-5 py-4">
              <Button type="button" className="w-full" onClick={close}>
                {t('tags.done')}
              </Button>
            </div>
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
          aria-label={t('tags.choose')}
          finalFocus={() => anchor}
          className="w-[max(20rem,var(--anchor-width))] min-w-0 data-[chips=true]:min-w-0 dark:ring-foreground/25"
        >
          {search}
          {list('max-h-[min(22rem,calc(var(--available-height)-3.5rem))]')}
        </ComboboxContent>
      </ComboboxPrimitive.Portal>
    </Combobox>
  )
}
