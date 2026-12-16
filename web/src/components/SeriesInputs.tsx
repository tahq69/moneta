import { useTranslation } from 'react-i18next'

import { DateField } from '@/components/DateField'
import { MoneyField } from '@/components/MoneyField'
import { SelectField } from '@/components/SelectField'
import { SwitchField } from '@/components/SwitchField'
import { TextField } from '@/components/TextField'
import { EVERY, type SeriesDraft } from '@/lib/recurring'

type Props = {
  draft: SeriesDraft
  onChange: (draft: SeriesDraft) => void
  /** People tried to save: now it is said what is missing. */
  tried: boolean
}

/** What a recurring payment is called, how often it comes, when, and how much it is. */
export function SeriesInputs({ draft, onChange, tried }: Props) {
  const { t } = useTranslation()
  const set = (part: Partial<SeriesDraft>) => onChange({ ...draft, ...part })
  return (
    <>
      <TextField
        label={t('recurring.name')}
        maxLength={40}
        autoComplete="off"
        value={draft.name}
        onValueChange={(name) => set({ name })}
      />
      <SelectField
        label={t('recurring.howOften')}
        options={EVERY.map((value) => ({ value, label: t(`recurring.every.${value}`) }))}
        value={draft.every}
        onValueChange={(every) => set({ every })}
      />
      <DateField
        label={t('recurring.nextOne')}
        hint={t('recurring.nextHint')}
        value={draft.next}
        onValueChange={(next) => set({ next })}
      />
      <MoneyField
        label={t(draft.varies ? 'recurring.aboutAmount' : 'recurring.amount')}
        error={tried && draft.amount !== undefined && draft.amount <= 0 ? t('debts.needAmount') : undefined}
        value={draft.amount}
        onValueChange={(amount) => set({ amount })}
      />
      <SwitchField
        label={t('recurring.varies')}
        hint={t('recurring.variesHint')}
        checked={draft.varies}
        onCheckedChange={(varies) => set({ varies })}
      />
    </>
  )
}
