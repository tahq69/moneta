import { ClipboardPasteIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { FileField } from '@/components/FileField'
import { FormError } from '@/components/FormError'
import { PasteSheet } from '@/components/PasteSheet'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'

/** A file, or text that was copied from a page of the bank. */
export type Source = File | string

type Props = {
  /** What the file is. */
  label: string
  pasteLabel: string
  pasteHint: string
  /** A rejected promise shows the message of its error. */
  onRead: (source: Source) => Promise<void>
}

/** Where every import begins: a file with a table, or pasted text. */
export function SourceField({ label, pasteLabel, pasteHint, onRead }: Props) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [pasting, setPasting] = useState(false)

  async function choose(file: File) {
    setBusy(true)
    setError(undefined)
    try {
      await onRead(file)
    } catch (problem) {
      setError((problem as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <FileField label={label} accept=".csv,.txt,.xls,.xlsx" file={undefined} onFileChange={(file) => void choose(file)} />
      <FormError message={error} />
      <div className="flex min-h-10 items-center">
        {busy ? (
          <p role="status" className="flex items-center gap-3">
            <Spinner aria-hidden />
            {t('imports.reading')}
          </p>
        ) : (
          <Button type="button" variant="ghost" className="-ml-3" onClick={() => setPasting(true)}>
            <ClipboardPasteIcon aria-hidden />
            {t('imports.paste')}
          </Button>
        )}
      </div>
      <PasteSheet
        open={pasting}
        onClose={() => setPasting(false)}
        label={pasteLabel}
        hint={pasteHint}
        onPaste={async (text) => {
          await onRead(text)
          setPasting(false)
        }}
      />
    </div>
  )
}
