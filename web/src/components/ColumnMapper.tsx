import { type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { SelectField } from '@/components/SelectField'
import { columnsOf, DATE_FORMATS, SCHEDULE_SEPARATORS, SEPARATORS, type TableSettings, valuesOf, withRole } from '@/lib/imports'
import { usePhone } from '@/lib/usePhone'

const ROWS = 6

/** What a line of the file means: a problem names the cell that is to blame. */
type Line = { line: number; status: string; problem?: string; column?: number }

export type MapperProps<R extends string, S extends TableSettings<R>> = {
  settings: S
  onChange: (settings: S) => void
  /** The first lines of the file, split into cells. */
  cells: string[][]
  /** What the lines mean with these settings: cells that cannot be read are marked. */
  lines: Line[]
}
type Props<R extends string, S extends TableSettings<R>> = MapperProps<R, S> & {
  /** What a column can hold. "ignore" is one of them. */
  roles: { value: R; label: string }[]
  /** Roles that more than one column can have. */
  several: readonly R[]
  /** Offer "Spaces" as a way to split the columns: only for schedules. */
  spaces?: boolean
  /** What else there is to say about such files. */
  children?: ReactNode
}

/**
 * Shows the first lines of a file and asks what each column holds: above the columns of a table, and on phones
 * as a list of columns with examples. The server reads the file again after every change (docs/spec.md §8.3).
 */
export function ColumnMapper<R extends string, S extends TableSettings<R>>(props: Props<R, S>) {
  const { settings, onChange, cells, children } = props
  const { t } = useTranslation()
  const phone = usePhone()
  const set = (next: Partial<TableSettings<R>>) => onChange({ ...settings, ...next })

  return (
    <div className="flex flex-col gap-8">
      <div className="grid grid-cols-2 items-end gap-x-4 gap-y-6 xl:grid-cols-4">
        <SelectField
          label={t('mapper.separator')}
          options={(props.spaces ? SCHEDULE_SEPARATORS : SEPARATORS).map((value) => ({ value, label: t(`mapper.separators.${NAMES[value]}`) }))}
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
      {children}
    </div>
  )
}

const NAMES = { ';': 'semicolon', ',': 'comma', '\t': 'tab', ' ': 'spaces' } as const

/** The last day of 2026 as a date of this kind: only there the day and the month cannot be mixed up. */
const example = (dates: string) => dates.replace('DD', '31').replace('MM', '12').replace('YYYY', '2026')

function useColumns<R extends string, S extends TableSettings<R>>({ roles, several, ...props }: Props<R, S>) {
  const { t } = useTranslation()
  const { settings, onChange } = props
  return columnsOf(props, (number) => t('mapper.column', { number })).map((column) => ({
    ...column,
    options: roles,
    onRole: (next: R) => onChange({ ...settings, columns: withRole(settings.columns, column.index, next, several) }),
  }))
}

function ColumnTable<R extends string, S extends TableSettings<R>>(props: Props<R, S>) {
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

function ColumnList<R extends string, S extends TableSettings<R>>(props: Props<R, S>) {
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
