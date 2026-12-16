import { WandSparklesIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ResultMark } from '@/components/Mark'
import { Button } from '@/components/ui/button'
import type { CategoryView } from '@/lib/categories'
import type { Debt } from '@/lib/debts'
import type { RuleSuggestion } from '@/lib/rules'

const ROOM = 3 // at once, so that the rules stay in sight; an answer makes room for the next one

type Props = {
  suggestions: RuleSuggestion[]
  categories: Map<number, CategoryView>
  debts: Debt[]
  /** What its payments get, in words: a category, an account or a debt. */
  resultOf: (suggestion: RuleSuggestion) => string
  /** Opens the page of a new rule with everything filled in: nothing changes before people see what would. */
  onMake: (suggestion: RuleSuggestion) => void
  /** Never asked again. */
  onDismiss: (suggestion: RuleSuggestion) => Promise<unknown>
}

/** What people chose by hand again and again, and Moneta could do for them. */
export function RuleSuggestions({ suggestions, categories, debts, resultOf, onMake, onDismiss }: Props) {
  const { t } = useTranslation()
  const [pending, setPending] = useState(false)

  async function dismiss(suggestion: RuleSuggestion) {
    setPending(true)
    await onDismiss(suggestion)
    setPending(false)
  }

  return (
    <ul className="flex flex-col gap-6">
      {suggestions.slice(0, ROOM).map((suggestion) => {
        const { key, words, category, byHand, changes } = suggestion
        return (
          <li key={key} className="flex gap-4">
            <ResultMark result={suggestion} category={category === undefined ? undefined : categories.get(category)} debts={debts} />
            <div className="min-w-0 flex-1">
              <p className="wrap-anywhere">
                {words} → {resultOf(suggestion)}
              </p>
              <p className="text-sm text-pretty text-muted-foreground">
                {t('rules.byHand', { count: byHand })}
                {changes > 0 && ` ${t('rules.wouldGet', { count: changes })}`}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button type="button" variant="secondary" disabled={pending} onClick={() => onMake(suggestion)}>
                  <WandSparklesIcon aria-hidden />
                  {t('rules.make')}
                  <span className="sr-only">: {words}</span>
                </Button>
                <Button type="button" variant="ghost" disabled={pending} onClick={() => void dismiss(suggestion)}>
                  {t('recurring.dismiss')}
                  <span className="sr-only">: {words}</span>
                </Button>
              </div>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
