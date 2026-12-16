import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { FormError } from '@/components/FormError'
import { Message } from '@/components/Message'
import { StatementLines } from '@/components/StatementLines'
import { StatementMapper } from '@/components/StatementMapper'
import { SubmitButton } from '@/components/SubmitButton'
import { TextField } from '@/components/TextField'
import { Button } from '@/components/ui/button'
import { type Format, type FormatSettings, missingRoles, type Reading } from '@/lib/imports'

type Props = {
  /** The file as it was read so far, with a format or with a guess. */
  start: Reading
  /** Reads the file again with other settings. */
  onRead: (settings: FormatSettings) => Promise<Reading>
  onSave: (format: Pick<Format, 'name' | 'headers' | 'settings'>) => Promise<void>
  onBack: () => void
}

/** Teaches Moneta a new kind of file, or corrects one. What it reads is shown below and follows every change. */
export function FormatEditor({ start, onRead, onSave, onBack }: Props) {
  const { t } = useTranslation()
  const [settings, setSettings] = useState(start.settings)
  const [reading, setReading] = useState(start)
  const [name, setName] = useState(start.format?.name ?? '')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()
  const asked = useRef(0)
  const missing = missingRoles(settings)

  async function change(next: FormatSettings) {
    setSettings(next)
    setError(undefined)
    const question = ++asked.current
    try {
      const answer = await onRead(next)
      if (question !== asked.current) return // a later change is on its way
      setReading(answer)
      setSettings(answer.settings) // split in another way, the file has other columns
    } catch (problem) {
      if (question === asked.current) setError((problem as Error).message)
    }
  }

  async function save() {
    setPending(true)
    setError(undefined)
    try {
      await onSave({ name: name.trim(), headers: reading.cells[settings.firstLine - 2] ?? [], settings })
    } catch (problem) {
      setError((problem as Error).message)
    } finally {
      setPending(false)
    }
  }

  return (
    <form
      className="flex flex-col gap-10"
      onSubmit={(e) => {
        e.preventDefault()
        if (!missing.length) void save()
      }}
    >
      <StatementMapper
        settings={settings}
        onChange={(next) => void change(next)}
        cells={reading.cells}
        lines={reading.lines}
      />
      <div className="grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-16">
        <section>
          <h3 className="mb-4 text-xl font-medium tracking-tight">{t('imports.result')}</h3>
          <div aria-live="polite">
            {missing.length > 0 && (
              <Message title={t('imports.stillMissing')}>
                <ul className="list-disc pl-4">
                  {missing.map((what) => (
                    <li key={what}>{t(`imports.missing.${what}`)}</li>
                  ))}
                </ul>
              </Message>
            )}
          </div>
          {missing.length === 0 && <StatementLines lines={reading.lines} step={5} />}
        </section>
        <div className="flex flex-col gap-6">
          <TextField
            label={t('formats.name')}
            hint={t(start.format?.kind === 'ready' ? 'formats.changeReadyHint' : 'formats.nameHint')}
            maxLength={40}
            autoComplete="off"
            value={name}
            onValueChange={setName}
          />
          <FormError message={error} />
          <div className="flex flex-wrap justify-between gap-2">
            <Button type="button" variant="ghost" className="-ml-3" onClick={onBack}>
              {t('common.back')}
            </Button>
            <SubmitButton pending={pending}>{t('imports.saveFormat')}</SubmitButton>
          </div>
        </div>
      </div>
    </form>
  )
}
