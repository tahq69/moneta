import { ChevronDownIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { ColumnMapper, type MapperProps } from '@/components/ColumnMapper'
import { SelectField } from '@/components/SelectField'
import { columnsOf, type FormatSettings, type LineRule, type Role, ROLES, valuesOf } from '@/lib/imports'

const NONE = -1 // "no column" in a list of columns

type Props = MapperProps<Role, FormatSettings>

/** What each column of a statement holds, what marks money out, and which lines are no payments. */
export function StatementMapper(props: Props) {
  const { settings, onChange } = props
  const { t } = useTranslation()
  const set = (next: Partial<FormatSettings>) => onChange({ ...settings, ...next })
  const direction = settings.columns.indexOf('direction')

  return (
    <ColumnMapper
      {...props}
      roles={ROLES.map((value) => ({ value, label: t(`mapper.roles.${value}`) }))}
      several={['ignore', 'description']}
    >
      {direction >= 0 && (
        <div className="sm:max-w-sm">
          <SelectField
            label={t('mapper.outValue')}
            hint={t('mapper.outValueHint')}
            placeholder={t('mapper.choose')}
            options={valuesOf(props, direction).map((value) => ({ value, label: value }))}
            value={settings.outValue || undefined}
            onValueChange={(outValue) => set({ outValue })}
          />
        </div>
      )}
      <details className="group">
        <summary className="-mx-3 flex w-fit cursor-pointer list-none items-center gap-2 rounded-full px-3 py-2 font-medium outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring">
          {t('mapper.special')}
          <ChevronDownIcon aria-hidden className="size-4 transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-4 flex flex-col gap-6">
          <p className="max-w-2xl text-muted-foreground">{t('mapper.specialHint')}</p>
          {(['payments', 'opening', 'closing'] as const).map((name) => (
            <RuleFields key={name} name={name} {...props} />
          ))}
        </div>
      </details>
    </ColumnMapper>
  )
}

/** "Lines where [this column] says [this]". */
function RuleFields({ name, ...props }: Props & { name: 'payments' | 'opening' | 'closing' }) {
  const { settings, onChange } = props
  const { t } = useTranslation()
  const columns = columnsOf(props, (number) => t('mapper.column', { number }))
  const rule = settings[name]
  const set = (next: LineRule | undefined) => onChange({ ...settings, [name]: next })

  return (
    <div className="grid max-w-2xl gap-4 sm:grid-cols-2">
      <SelectField
        label={t(`mapper.rules.${name}`)}
        options={[
          { value: NONE, label: t(name === 'payments' ? 'mapper.allLines' : 'mapper.noLine') },
          ...columns.map((column) => ({ value: column.index, label: column.name })),
        ]}
        value={rule?.column ?? NONE}
        onValueChange={(column) => set(column === NONE ? undefined : { column, value: valuesOf(props, column)[0] ?? '' })}
      />
      {rule && (
        <SelectField
          label={t('mapper.says')}
          options={valuesOf(props, rule.column).map((value) => ({ value, label: value }))}
          value={rule.value}
          onValueChange={(value) => set({ ...rule, value })}
        />
      )}
    </div>
  )
}
