import { ChevronDownIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { SelectField } from '@/components/SelectField'
import {
  DATE_FORMATS,
  type FormatSettings,
  type LineRule,
  type Role,
  ROLES,
  SEPARATORS,
  type StatementLine,
  withRole,
} from '@/lib/imports'
import { usePhone } from '@/lib/usePhone'

const ROWS = 6
const NONE = -1 // "no column" in a list of columns

type Props = {
  settings: FormatSettings
  onChange: (settings: FormatSettings) => void
  /** The first lines of the file, split into cells. */
  cells: string[][]
  /** What the lines mean with these settings: cells that cannot be read are marked. */
  lines: StatementLine[]
}

/**
 * Shows the first lines of a file and asks what each column holds: above the columns of a table, and on phones
 * as a list of columns with examples. The server reads the file again after every change (docs/spec.md §8.3).
 */
export function ColumnMapper(props: Props) {
  const { settings, onChange, cells } = props
  const { t } = useTranslation()
  const phone = usePhone()
  const set = (next: Partial<FormatSettings>) => onChange({ ...settings, ...next })
  const direction = settings.columns.indexOf('direction')

  return (
    <div className="flex flex-col gap-8">
      <div className="grid grid-cols-2 items-end gap-x-4 gap-y-6 xl:grid-cols-4">
        <SelectField
          label={t('mapper.separator')}
          options={SEPARATORS.map((value) => ({ value, label: t(`mapper.separators.${NAMES[value]}`) }))}
          value={settings.separator}
          onValueChange={(separator) => set({ separator })}
        />
        <SelectField
          label={t('mapper.firstLine')}
          options={cells.slice(0, 15).map((_, i) => ({ value: i + 1, label: t('imports.line', { line: i + 1 }) }))}
          value={settings.firstLine}
          onValueChange={(firstLine) => set({ firstLine })}
        />
        <SelectField
          label={t('mapper.dates')}
          options={DATE_FORMATS.map((value) => ({ value, label: example(value) }))}
          value={settings.dates}
          onValueChange={(dates) => set({ dates })}
        />
        <SelectField
          label={t('mapper.amounts')}
          options={[
            { value: ',', label: '1 234,56' },
            { value: '.', label: '1,234.56' },
          ]}
          value={settings.decimal}
          onValueChange={(decimal) => set({ decimal })}
        />
      </div>
      {phone ? <ColumnList {...props} /> : <ColumnTable {...props} />}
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
    </div>
  )
}

const NAMES = { ';': 'semicolon', ',': 'comma', '\t': 'tab' } as const

/** The last day of 2026 as a date of this kind: only there the day and the month cannot be mixed up. */
const example = (dates: string) => dates.replace('DD', '31').replace('MM', '12').replace('YYYY', '2026')

/** The different texts of a column, for lists to choose from. */
const valuesOf = ({ cells, settings }: Props, column: number) =>
  [...new Set(cells.slice(settings.firstLine - 1).map((row) => row[column]))].filter(Boolean).slice(0, 20)

function useColumns({ cells, settings, onChange }: Props) {
  const { t } = useTranslation()
  const names = cells[settings.firstLine - 2] ?? []
  return settings.columns.map((role, index) => ({
    index,
    role,
    name: names[index] || t('mapper.column', { number: index + 1 }),
    options: ROLES.map((value) => ({ value, label: t(`mapper.roles.${value}`) })),
    onRole: (next: Role) => onChange({ ...settings, columns: withRole(settings.columns, index, next) }),
  }))
}

function ColumnTable(props: Props) {
  const { settings, cells, lines } = props
  const { t } = useTranslation()
  const columns = useColumns(props)
  const meaning = new Map(lines.map((line) => [line.line, line]))
  // The first lines, and then those with a problem: they are what people came to repair.
  const rows = cells
    .map((row, i) => ({ row, line: i + 1, means: meaning.get(i + 1) }))
    .slice(settings.firstLine - 1)
    .filter(({ means }, i) => i < ROWS || means?.status === 'problem')
    .slice(0, ROWS + 4)

  return (
    // As wide as the glass, so that a long table disappears behind its edge.
    <div className="relative -mx-5 overflow-x-auto px-5 pb-2 md:-mx-8 md:px-8">
      <table className="w-full border-separate border-spacing-0 text-sm">
        <thead>
          <tr>
            <td />
            {columns.map(({ index, role, name, options, onRole }) => (
              <th key={index} scope="col" className="min-w-40 px-1.5 pb-3 text-left align-bottom font-normal">
                <span className="mb-2 block px-1.5 font-medium">{name}</span>
                <SelectField compact label={name} options={options} value={role} onValueChange={onRole} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ row, line, means }) => (
            <tr key={line}>
              <th scope="row" className="border-t border-transparent py-2 pr-2 text-left align-top font-normal text-muted-foreground tabular-nums">
                <span className="sr-only">{t('imports.line', { line })}</span>
                <span aria-hidden>{line}</span>
              </th>
              {columns.map(({ index, role }) => {
                const wrong = means?.status === 'problem' && means.column === index
                const unused = role === 'ignore' || !means || means.status === 'skipped'
                return (
                  <td key={index} className="border-t px-1.5 py-1 align-top">
                    <span
                      className={`block rounded-lg px-1.5 py-1 ${wrong ? 'bg-warning-soft' : unused ? 'text-muted-foreground' : ''}`}
                    >
                      {row[index]}
                      {wrong && <span className="block font-medium">{means.problem}</span>}
                    </span>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ColumnList(props: Props) {
  return (
    <div className="flex flex-col gap-6">
      {useColumns(props).map(({ index, role, name, options, onRole }) => (
        <SelectField
          key={index}
          label={name}
          hint={valuesOf(props, index).slice(0, 2).join(' · ') || undefined}
          options={options}
          value={role}
          onValueChange={onRole}
        />
      ))}
    </div>
  )
}

/** "Lines where [this column] says [this]". */
function RuleFields({ name, ...props }: Props & { name: 'payments' | 'opening' | 'closing' }) {
  const { settings, onChange } = props
  const { t } = useTranslation()
  const columns = useColumns(props)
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
