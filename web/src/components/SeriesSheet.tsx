import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { AccountField } from '@/components/AccountField'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { FormSheet, SheetForm } from '@/components/FormSheet'
import { SeriesInputs } from '@/components/SeriesInputs'
import { SwitchField } from '@/components/SwitchField'
import { TextField } from '@/components/TextField'
import { TogglePill } from '@/components/TogglePill'
import { Button } from '@/components/ui/button'
import type { Account, Person } from '@/lib/accounts'
import { type NewSeries, readDraft, type Series, type SeriesDraft, stepDate } from '@/lib/recurring'
import { DIRECTIONS } from '@/lib/transactions'

type Props = {
  /** The one to change. Without it the sheet makes a new one. */
  series?: Series
  accounts: Account[]
  people: Person[]
  /** "2026-03-05" */
  today: string
  onSave: (fields: NewSeries) => Promise<unknown>
  /** It does not come any more, or after all it does. */
  onEnded?: (ended: boolean) => void
  onDelete?: () => void
}

/** Makes a recurring payment by hand, before its first payment is here, or changes one. */
export function SeriesSheet({ open, onClose, ...form }: Props & { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <FormSheet open={open} onClose={onClose} title={t(form.series ? 'recurring.one' : 'recurring.new')}>
      <SeriesForm {...form} />
    </FormSheet>
  )
}

function SeriesForm({ series, accounts, people, today, onSave, onEnded, onDelete }: Props) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState<SeriesDraft>(
    series ?? { name: '', kind: 'out', every: 'month', next: stepDate(today, 'month'), amount: 0, varies: false },
  )
  const [words, setWords] = useState('')
  const [tried, setTried] = useState(false)
  const set = (part: Partial<SeriesDraft>) => setDraft({ ...draft, ...part })

  async function save() {
    setTried(true)
    const fields = readDraft(draft)
    if (fields) await onSave({ ...fields, words: words.trim() || undefined })
  }

  return (
    <SheetForm
      onSubmit={save}
      submit={t('common.save')}
      more={
        series && (
          <div className="mt-8">
            <p className="text-sm text-pretty text-muted-foreground">{t(series.ended ? 'recurring.goOnHint' : 'recurring.endHint')}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button type="button" variant="secondary" onClick={() => onEnded?.(!series.ended)}>
                {t(series.ended ? 'recurring.goOn' : 'recurring.end')}
              </Button>
              <ConfirmDialog
                title={t('recurring.deleteTitle', { name: series.name })}
                text={t('recurring.deleteText')}
                action={t('recurring.delete')}
                onConfirm={() => onDelete?.()}
              >
                <Button type="button" variant="destructive">
                  {t('recurring.delete')}
                </Button>
              </ConfirmDialog>
            </div>
          </div>
        )
      }
    >
      {!series && (
        <div role="group" aria-label={t('transactions.direction')} className="flex flex-wrap gap-2">
          {DIRECTIONS.map((kind) => (
            <TogglePill key={kind} pressed={draft.kind === kind} onClick={() => set({ kind })}>
              {t(`transactions.directions.${kind}`)}
            </TogglePill>
          ))}
        </div>
      )}
      <SeriesInputs draft={draft} onChange={setDraft} tried={tried} />
      {!series && (
        <>
          <AccountField
            label={t('transactions.account')}
            accounts={accounts.filter((a) => !a.archived && a.type !== 'loan')}
            people={people}
            value={draft.account}
            onValueChange={(account) => typeof account === 'number' && set({ account })}
          />
          <TextField
            label={t('recurring.words')}
            hint={t('recurring.wordsHint')}
            required={false}
            maxLength={60}
            autoComplete="off"
            value={words}
            onValueChange={setWords}
          />
        </>
      )}
      {draft.kind === 'in' && (
        <SwitchField
          label={t('recurring.payday')}
          hint={t('recurring.paydayHint')}
          checked={!!draft.payday}
          onCheckedChange={(payday) => set({ payday })}
        />
      )}
    </SheetForm>
  )
}
