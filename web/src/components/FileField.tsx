import { FileUpIcon } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

type Props = {
  label: string
  /** File name endings, such as ".csv,.xls". */
  accept: string
  file: File | undefined
  onFileChange: (file: File) => void
}

/** A file from this device: chosen with a click or dropped on the field. */
export function FileField({ label, accept, file, onFileChange }: Props) {
  const { t } = useTranslation()
  const id = useId()
  const [over, setOver] = useState(false)

  return (
    <label
      htmlFor={id}
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        const dropped = e.dataTransfer.files[0]
        if (dropped) onFileChange(dropped)
      }}
      className={`relative flex min-h-44 cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-input p-6 text-center transition-colors hover:bg-accent has-focus-visible:ring-3 has-focus-visible:ring-ring ${over ? 'bg-accent' : ''}`}
    >
      <FileUpIcon aria-hidden strokeWidth={1.5} className="size-8" />
      {file && <span className="font-medium wrap-anywhere">{file.name}</span>}
      <span>
        <span className="underline underline-offset-4">{t(file ? 'file.change' : 'file.choose')}</span>
        {!file && <span className="max-md:hidden"> {t('file.drop')}</span>}
      </span>
      <input
        id={id}
        type="file"
        aria-label={label}
        accept={accept}
        className="sr-only"
        onChange={(e) => {
          const chosen = e.target.files?.[0]
          if (chosen) onFileChange(chosen)
        }}
      />
    </label>
  )
}
