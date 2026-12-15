import { SearchIcon, XIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'

const PAUSE = 300 // ms without a key before the list follows

type Props = {
  label: string
  value: string
  /** Comes when people stop typing, not with every letter. */
  onValueChange: (value: string) => void
  className?: string
}

/** Searches while people type. */
export function SearchField({ label, value, onValueChange, className }: Props) {
  const { t } = useTranslation()
  const [text, setText] = useState(value)
  const [told, setTold] = useState(value)
  const input = useRef<HTMLInputElement>(null)
  const tell = useRef(onValueChange)
  useEffect(() => {
    tell.current = onValueChange
  })

  // Changed from outside, such as by "Show everything".
  if (value !== told) {
    setTold(value)
    setText(value)
  }

  useEffect(() => {
    if (text.trim() === told) return
    const timer = setTimeout(() => {
      setTold(text.trim())
      tell.current(text.trim())
    }, PAUSE)
    return () => clearTimeout(timer)
  }, [text, told])

  return (
    <InputGroup className={className}>
      <InputGroupInput
        ref={input}
        type="text"
        role="searchbox"
        enterKeyHint="search"
        aria-label={label}
        placeholder={label}
        maxLength={100}
        autoComplete="off"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <InputGroupAddon>
        <SearchIcon aria-hidden />
      </InputGroupAddon>
      {text && (
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            size="icon-sm"
            aria-label={t('common.clear')}
            onClick={() => {
              setText('')
              input.current?.focus()
            }}
          >
            <XIcon aria-hidden />
          </InputGroupButton>
        </InputGroupAddon>
      )}
    </InputGroup>
  )
}
