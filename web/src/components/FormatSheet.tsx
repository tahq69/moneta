import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/ConfirmDialog'
import { FormSheet, SheetForm } from '@/components/FormSheet'
import { Message } from '@/components/Message'
import { TextField } from '@/components/TextField'
import { Button } from '@/components/ui/button'
import type { Format } from '@/lib/imports'

type Props = {
  format: Format
  onRename: (name: string) => Promise<unknown>
  /** Takes the version that comes with Moneta. */
  onReset: () => void
  onDelete: () => void
}

/** What Moneta knows about the files of a bank. The columns are changed with a file at hand, on the import page. */
export function FormatSheet({ open, onClose, ...form }: Props & { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const { format } = form
  return (
    <FormSheet open={open} onClose={onClose} title={format.kind === 'fixed' ? format.name : t('formats.one')}>
      {format.kind === 'fixed' ? (
        <p className="px-5 pb-8 text-muted-foreground md:px-7">{t('formats.fixedText')}</p>
      ) : (
        <FormatForm {...form} />
      )}
    </FormSheet>
  )
}

function FormatForm({ format, onRename, onReset, onDelete }: Props) {
  const { t } = useTranslation()
  const [name, setName] = useState(format.name)
  const columns = format.settings.columns
    .map((role, i) => ({ role, name: format.headers[i] || t('mapper.column', { number: i + 1 }) }))
    .filter(({ role }) => role !== 'ignore')

  return (
    <SheetForm
      onSubmit={() => onRename(name.trim())}
      submit={t('common.save')}
      more={
        <div className="mt-8 flex flex-col items-start gap-8">
          {format.changed && (
            <Message title={t(format.newer ? 'formats.newer' : 'formats.changed')}>
              <p>{t(format.newer ? 'formats.newerText' : 'formats.changedText')}</p>
              <Button type="button" variant="outline" className="mt-3" onClick={onReset}>
                {t(format.newer ? 'formats.takeNewer' : 'formats.takeOriginal')}
              </Button>
            </Message>
          )}
          <section className="w-full">
            <h3 className="font-medium">{t('formats.columns')}</h3>
            <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2">
              {columns.map((column) => (
                <div key={column.name} className="contents">
                  <dt className="text-muted-foreground">{column.name}</dt>
                  <dd>{t(`mapper.roles.${column.role}`)}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-sm text-muted-foreground">{t('formats.columnsHint')}</p>
          </section>
          {format.kind === 'own' && (
            <ConfirmDialog
              title={t('formats.deleteTitle', { name: format.name })}
              text={t('formats.deleteText')}
              action={t('formats.delete')}
              onConfirm={onDelete}
            >
              <Button type="button" variant="destructive">
                {t('formats.delete')}
              </Button>
            </ConfirmDialog>
          )}
        </div>
      }
    >
      <TextField label={t('formats.name')} maxLength={40} autoComplete="off" value={name} onValueChange={setName} />
    </SheetForm>
  )
}
