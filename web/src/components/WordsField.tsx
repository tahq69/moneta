import { XIcon } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'

type Props = {
  label: string
  /** Any of them is enough. */
  words: string[]
  onChange: (words: string[]) => void
}

/** A few words or phrases. What is being typed counts already; Enter makes place for the next one. */
export function WordsField({ label, words, onChange }: Props) {
  const { t } = useTranslation()
  const id = useId()
  const [text, setText] = useState('')
  const typed = text.trim()
  const done = typed && words.at(-1) === typed ? words.slice(0, -1) : words

  function type(next: string) {
    setText(next)
    onChange(next.trim() ? [...done, next.trim()] : done)
  }

  return (
    <Field>
      <FieldLabel htmlFor={id} className="sr-only">
        {label}
      </FieldLabel>
      <div className="flex min-h-11 flex-wrap items-center gap-1.5 rounded-lg border border-input px-1.5 py-1 transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30">
        {done.map((word, i) => (
          <span key={i} className="flex max-w-full items-center rounded-full bg-secondary pl-3 text-base md:text-sm">
            <span className="min-w-0 wrap-anywhere">{word}</span>
            <button
              type="button"
              aria-label={t('rules.removeWord', { word })}
              onClick={() => onChange(words.filter((_, at) => at !== i))}
              className="relative grid size-8 shrink-0 place-items-center rounded-full outline-none after:absolute after:-inset-y-1 after:inset-x-0 hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring"
            >
              <XIcon aria-hidden className="size-3.5" />
            </button>
          </span>
        ))}
        <input
          id={id}
          type="text"
          autoComplete="off"
          autoCapitalize="none"
          maxLength={100}
          aria-describedby={`${id}-hint`}
          placeholder={t(done.length ? 'rules.orWord' : 'rules.word')}
          value={text}
          onChange={(e) => type(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && typed) {
              e.preventDefault() // not the form
              setText('')
            } else if (e.key === 'Backspace' && !text && done.length) {
              onChange(done.slice(0, -1))
            }
          }}
          onBlur={() => setText('')}
          className="h-8 min-w-32 flex-1 bg-transparent px-2.5 text-base outline-none placeholder:text-muted-foreground md:text-sm"
        />
      </div>
      <FieldDescription id={`${id}-hint`}>{t('rules.wordsHint')}</FieldDescription>
    </Field>
  )
}
