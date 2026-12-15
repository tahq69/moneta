import { cn } from 'cn'
import { useTranslation } from 'react-i18next'

import { type Condition, pressWord, wordsOf } from '@/lib/rules'
import type { Transaction } from '@/lib/transactions'

type Props = {
  payment: Transaction
  /** Only conditions that pressed words can say (see isPressed). */
  conditions: Condition[]
  onChange: (conditions: Condition[]) => void
}

/** The text of a payment, word by word. People press the words that a rule looks for; neighbours become one phrase. */
export function WordPicker({ payment, conditions, onChange }: Props) {
  const { t } = useTranslation()
  const lines = (['who', 'description'] as const)
    .map((place) => ({ place, words: wordsOf(payment, place, conditions) }))
    .filter(({ words }) => words.length > 0)

  return (
    <div className="flex flex-col gap-4">
      {lines.map(({ place, words }) => (
        <div key={place} role="group" aria-label={t(`rules.places.${place}`)}>
          <p aria-hidden className="mb-2 text-sm text-muted-foreground">
            {t(`rules.places.${place}`)}
          </p>
          <div className="flex flex-wrap gap-y-1.5">
            {words.map(({ text, on }, i) => {
              const before = on && words[i - 1]?.on
              const after = on && words[i + 1]?.on
              if (!/[\p{L}\p{N}]/u.test(text)) {
                return (
                  <span key={i} className="mr-1.5 self-center">
                    {text}
                  </span>
                )
              }
              return (
                <button
                  key={i}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onChange(pressWord(payment, place, i, conditions))}
                  className={cn(
                    'min-h-10 max-w-full rounded-full px-3.5 wrap-anywhere transition-colors outline-none focus-visible:relative focus-visible:ring-3 focus-visible:ring-ring',
                    on ? 'bg-primary text-primary-foreground' : 'bg-secondary hover:bg-input/30',
                    before && 'rounded-l-none pl-0.5',
                    after ? 'rounded-r-none pr-0.5' : 'mr-1.5',
                  )}
                >
                  {text}
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}
