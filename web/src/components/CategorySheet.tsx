import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CategoryField } from '@/components/CategoryField'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { FormSheet, SheetForm } from '@/components/FormSheet'
import { CategoryIcon, CategoryMark } from '@/components/Mark'
import { RadioGrid } from '@/components/RadioGrid'
import { SelectField } from '@/components/SelectField'
import { TextField } from '@/components/TextField'
import { Button } from '@/components/ui/button'
import { type Category, type CategoryFields, categoryName, type CategoryKind, nameLanguage } from '@/lib/categories'
import { CATEGORY_ICON_NAMES } from '@/lib/categoryIcons'
import { type Language, LANGUAGE_NAMES, LANGUAGES } from '@/lib/i18n'
import { TAX_RULES, type TaxRule } from '@/lib/tax'

const COLORS = Array.from({ length: 8 }, (_, i) => i + 1)
const colorOf = (number: number) => `var(--series-${number})`

type Props = {
  categories: Category[]
  /** The category to change. Without it the sheet makes a new one. */
  category?: Category
  /** The kind a new one begins with. */
  kind?: CategoryKind
  onSave: (fields: CategoryFields) => Promise<unknown>
  /** What used it goes to another category. Without `to` nothing used it. */
  onDelete: (category: Category, to?: number) => Promise<unknown>
  /** Asks about the tax refund. Off until Moneta builds the report (M12, release 1.1). */
  taxRefund?: boolean
}

/** Makes, changes or deletes a category. */
export function CategorySheet({ open, onClose, ...form }: Props & { open: boolean; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const { category } = form
  // Deleting a category that is used asks where its payments go, in the same sheet.
  const [deleting, setDeleting] = useState(false)
  const name = category && categoryName(category, i18n.language)
  return (
    <FormSheet
      open={open}
      onClose={onClose}
      title={deleting ? t('categories.deleteTitle', { name }) : t(category ? 'categories.one' : 'categories.newTitle')}
    >
      {deleting && category ? (
        <MoveForm
          category={category}
          categories={form.categories}
          onDelete={form.onDelete}
          onBack={() => setDeleting(false)}
        />
      ) : (
        <CategoryForm {...form} onMove={() => setDeleting(true)} />
      )}
    </FormSheet>
  )
}

type FormProps = Props & { onMove: () => void }

function CategoryForm({ categories, category, kind: startKind, onSave, onDelete, onMove, taxRefund }: FormProps) {
  const { t, i18n } = useTranslation()
  // The name that is shown is the one to change, also when it is in another language.
  const main = category ? nameLanguage(category.names, i18n.language) : (i18n.language as Language)
  const others = LANGUAGES.filter((l) => l !== main)
  const [names, setNames] = useState(category?.names ?? {})
  const [kind, setKind] = useState(category?.kind ?? startKind ?? 'spending')
  const [parentId, setParentId] = useState(category?.parent)
  const [icon, setIcon] = useState(category?.icon ?? 'shapes')
  const [color, setColor] = useState(category?.color ?? 1)
  const [tax, setTax] = useState<TaxRule | 'none'>(category?.tax ?? 'none')

  const parent = categories.find((c) => c.id === parentId)
  const hasInside = categories.some((c) => c.parent !== undefined && c.parent === category?.id)
  const name = names[main]?.trim() ?? ''
  const taken = categories.some(
    (c) =>
      c.id !== category?.id &&
      c.parent === parentId &&
      c.kind === kind &&
      categoryName(c, i18n.language).toLowerCase() === name.toLowerCase(),
  )

  async function save() {
    if (taken || !name) return
    const filled = LANGUAGES.map((l) => [l, names[l]?.trim()]).filter(([, text]) => text)
    await onSave({ names: Object.fromEntries(filled), kind, parent: parentId, icon, color: parent?.color ?? color, ...(kind === 'spending' && tax !== 'none' && { tax }) })
  }

  return (
    <SheetForm
      onSubmit={save}
      submit={t('common.save')}
      more={
        category && (
          <div className="mt-8">
            {hasInside ? (
              <p className="text-sm text-muted-foreground">{t('categories.deleteBlocked')}</p>
            ) : category.payments || category.rules ? (
              <Button type="button" variant="destructive" onClick={onMove}>
                {t('categories.delete')}
              </Button>
            ) : (
              <ConfirmDialog
                title={t('categories.deleteTitle', { name: categoryName(category, i18n.language) })}
                text={t('categories.deleteUnused')}
                action={t('categories.delete')}
                onConfirm={() => void onDelete(category)}
              >
                <Button type="button" variant="destructive">
                  {t('categories.delete')}
                </Button>
              </ConfirmDialog>
            )}
          </div>
        )
      }
    >
      <p aria-live="polite" className="flex min-h-14 items-center gap-4 text-lg font-medium">
        <CategoryMark category={{ icon, color: colorOf(parent?.color ?? color) }} />
        <span className="min-w-0 wrap-break-word">
          {[parent && categoryName(parent, i18n.language), name || t('categories.newTitle')].filter(Boolean).join(' › ')}
        </span>
      </p>
      <TextField
        label={t('categories.name')}
        error={taken ? t('categories.taken', { name }) : undefined}
        maxLength={40}
        autoFocus={!category}
        autoComplete="off"
        value={names[main] ?? ''}
        onValueChange={(value) => setNames({ ...names, [main]: value })}
      />
      {!category && (
        <SelectField
          label={t('categories.kind')}
          options={(['spending', 'income'] as const).map((value) => ({ value, label: t(`categories.kinds.${value}`) }))}
          value={kind}
          onValueChange={(next) => {
            setKind(next)
            setParentId(undefined)
          }}
        />
      )}
      {!hasInside && (
        <SelectField
          label={t('categories.parent')}
          hint={t('categories.parentHint')}
          options={[
            { value: 0, label: t('categories.noParent') },
            ...categories
              .filter((c) => c.kind === kind && c.parent === undefined && c.id !== category?.id)
              .map((c) => ({
                value: c.id,
                label: categoryName(c, i18n.language),
                icon: <CategoryIcon icon={c.icon} />,
              })),
          ]}
          value={parentId ?? 0}
          onValueChange={(value) => setParentId(value || undefined)}
        />
      )}
      {taxRefund && kind === 'spending' && (
        <SelectField
          label={t('tax.title')}
          hint={t(tax === 'none' ? 'tax.categoryHint' : `tax.hints.${tax}`)}
          options={[
            { value: 'none' as const, label: t('tax.none') },
            ...TAX_RULES.map((value) => ({ value, label: t(value === 'ask' ? 'tax.ask' : `tax.kinds.${value}`) })),
          ]}
          value={tax}
          onValueChange={setTax}
        />
      )}
      {!parent && (
        <RadioGrid
          label={t('categories.color')}
          options={COLORS.map((value) => ({
            value,
            name: t(`categories.colors.${value}`),
            picture: <span aria-hidden className="size-7 rounded-full" style={{ background: colorOf(value) }} />,
          }))}
          value={color}
          onValueChange={setColor}
        />
      )}
      <RadioGrid
        label={t('categories.icon')}
        options={CATEGORY_ICON_NAMES.map((value) => ({
          value,
          name: t(`categories.icons.${value}`),
          picture: <CategoryIcon icon={value} />,
        }))}
        value={icon}
        onValueChange={setIcon}
      />
      {others.map((language, i) => (
        <TextField
          key={language}
          label={t('categories.nameIn', { language: LANGUAGE_NAMES[language] })}
          hint={i === others.length - 1 ? t('categories.namesHint') : undefined}
          lang={language}
          required={false}
          maxLength={40}
          autoComplete="off"
          value={names[language] ?? ''}
          onValueChange={(value) => setNames({ ...names, [language]: value })}
        />
      ))}
    </SheetForm>
  )
}

type MoveProps = Pick<Props, 'categories' | 'onDelete'> & { category: Category; onBack: () => void }

function MoveForm({ category, categories, onDelete, onBack }: MoveProps) {
  const { t } = useTranslation()
  const [to, setTo] = useState<number>()
  const [tried, setTried] = useState(false)
  const uses = [
    category.payments && t('categories.payments', { count: category.payments }),
    category.rules && t('categories.rules', { count: category.rules }),
  ].filter(Boolean)

  return (
    <SheetForm
      submit={t('categories.moveAndDelete')}
      onSubmit={async () => {
        setTried(true)
        if (to !== undefined) await onDelete(category, to)
      }}
      more={
        <Button type="button" variant="ghost" className="mt-6 -ml-4" onClick={onBack}>
          {t('common.back')}
        </Button>
      }
    >
      <p>{t('categories.moveText', { uses: uses.join(', ') })}</p>
      <CategoryField
        label={t('categories.moveTo')}
        placeholder={t('categories.choose')}
        error={tried && to === undefined ? t('categories.choose') : undefined}
        categories={categories.filter((c) => c.id !== category.id)}
        only={category.kind}
        value={to}
        onValueChange={(value) => typeof value === 'number' && setTo(value)}
      />
    </SheetForm>
  )
}
