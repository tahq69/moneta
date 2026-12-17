import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { FormError } from '@/components/FormError'
import { FormSheet } from '@/components/FormSheet'
import { Message } from '@/components/Message'
import { TogglePill } from '@/components/TogglePill'
import { Button } from '@/components/ui/button'
import type { Person } from '@/lib/accounts'
import { formatDate, formatMoney } from '@/lib/format'
import type { TaxChoice, TaxKind, TaxQuestion } from '@/lib/tax'

type Props = {
  /** Those that still wait for an answer. */
  questions: TaxQuestion[]
  people: Person[]
  onAnswer: (payments: number[], choice: TaxChoice) => Promise<unknown>
}

/** Asks what only people know: whom a payment was for, and whether it counts at all. */
export function TaxQuestionsSheet({ open, onClose, questions, ...props }: Props & { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  // Those that people want to answer payment by payment.
  const [split, setSplit] = useState<string[]>([])
  const shown = questions.flatMap((question) =>
    split.includes(question.id)
      ? question.payments.map((payment) => ({ ...question, id: `${question.id} ${payment.id}`, payments: [payment] }))
      : [question],
  )
  return (
    <FormSheet open={open} onClose={onClose} title={t('tax.questions')}>
      <div className="flex min-h-0 flex-1 flex-col gap-10 overflow-y-auto px-5 pt-1 pb-8 md:px-7">
        {shown.length === 0 ? (
          <Message tone="positive" title={t('tax.questionsDone')}>
            {t('tax.questionsDoneHint')}
          </Message>
        ) : (
          <>
            <p className="text-pretty text-muted-foreground">{t('tax.questionsText')}</p>
            {shown.map((question) => (
              <Question key={question.id} question={question} onSplit={() => setSplit([...split, question.id])} {...props} />
            ))}
          </>
        )}
      </div>
    </FormSheet>
  )
}

type QuestionProps = Pick<Props, 'people' | 'onAnswer'> & { question: TaxQuestion; onSplit: () => void }

function Question({ question, people, onAnswer, onSplit }: QuestionProps) {
  const { t, i18n } = useTranslation()
  const { who, payments } = question
  const [kind, setKind] = useState<TaxKind | 'none' | undefined>(question.kind)
  const [person, setPerson] = useState<number>()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()
  const amount = formatMoney(
    payments.reduce((sum, x) => sum + x.amount, 0),
    i18n.language,
  )
  const [first] = payments
  const complete = kind === 'none' || (kind !== undefined && person !== undefined)

  async function answer() {
    setPending(true)
    setError(undefined)
    try {
      await onAnswer(
        payments.map((x) => x.id),
        kind === 'none' ? { kind } : { kind: kind!, person },
      )
    } catch (problem) {
      setError((problem as Error).message)
    } finally {
      setPending(false)
    }
  }

  return (
    <section aria-label={`${who}, ${amount}`} className="flex flex-col items-start gap-4">
      <div>
        <p className="text-lg wrap-anywhere">{who}</p>
        <p className="text-3xl font-light tracking-tight tabular-nums">{amount}</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {payments.length === 1
            ? [formatDate(first.date, i18n.language), first.who && first.description].filter(Boolean).join(' · ')
            : t('categories.payments', { count: payments.length })}
        </p>
      </div>
      {/* A doctor counts in any case, unless people say it does not. */}
      <Pills
        label={t('tax.doesItCount')}
        options={[
          ...(question.kind ? [question.kind] : (['health', 'learning'] as const)).map((value) => ({ value, name: t(`tax.kinds.${value}`) })),
          { value: 'none' as const, name: t('tax.none') },
        ]}
        value={kind}
        onValueChange={setKind}
      />
      {kind !== undefined && kind !== 'none' && (
        <Pills
          label={t('tax.forWhom')}
          options={people.map(({ id, name }) => ({ value: id, name }))}
          value={person}
          onValueChange={setPerson}
        />
      )}
      <FormError message={error} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={pending || !complete} onClick={() => void answer()}>
          {t('common.save')}
        </Button>
        {payments.length > 1 && (
          <Button type="button" variant="ghost" onClick={onSplit}>
            {t('tax.oneByOne')}
          </Button>
        )}
      </div>
    </section>
  )
}

type PillsProps<Value> = {
  label: string
  options: { value: Value; name: string }[]
  value?: Value
  onValueChange: (value: Value) => void
}

function Pills<Value extends string | number>({ label, options, value, onValueChange }: PillsProps<Value>) {
  const id = useId()
  return (
    <div>
      <p id={id} className="mb-2 text-sm font-medium">
        {label}
      </p>
      <div role="group" aria-labelledby={id} className="flex flex-wrap gap-2">
        {options.map((option) => (
          <TogglePill key={option.value} pressed={option.value === value} onClick={() => onValueChange(option.value)}>
            {option.name}
          </TogglePill>
        ))}
      </div>
    </div>
  )
}
