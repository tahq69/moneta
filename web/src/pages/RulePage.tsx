import { ArrowLeftIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { CategoryField } from '@/components/CategoryField'
import { Columns } from '@/components/Columns'
import { ConditionList } from '@/components/ConditionList'
import { FormError } from '@/components/FormError'
import { GrowingPanel } from '@/components/GrowingPanel'
import { LoadFailed } from '@/components/LoadFailed'
import { Panel } from '@/components/Panel'
import { RulePreview } from '@/components/RulePreview'
import { Slide } from '@/components/Slide'
import { StepTitle } from '@/components/StepTitle'
import { TextField } from '@/components/TextField'
import { WordPicker } from '@/components/WordPicker'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Spinner } from '@/components/ui/spinner'
import { type Account, accountName, type Person } from '@/lib/accounts'
import { type Category, useCategories } from '@/lib/categories'
import { formatDate, formatMoney } from '@/lib/format'
import {
  type Condition,
  countChanges,
  type Done,
  type Extras,
  isComplete,
  type Preview,
  type Rule,
  type RuleDraft,
  ruleName,
  startConditions,
} from '@/lib/rules'
import type { Transaction } from '@/lib/transactions'
import { usePages } from '@/lib/usePages'
import { usePhone } from '@/lib/usePhone'
import { useTint } from '@/lib/useTint'

const PAUSE = 300 // ms without a change before the preview follows

type Data = {
  /** The payment the rule is made from. */
  payment?: Transaction
  /** The rule that is changed. */
  rule?: Rule
  /** Chosen before the page opened. */
  category?: number
  categories: Category[]
  recent: number[]
  accounts: Account[]
  people: Person[]
}
type Actions = {
  /** What the rule would do; nothing is saved. */
  onPreview: (draft: RuleDraft) => Promise<Preview>
  onSave: (draft: RuleDraft, extras: Extras) => Promise<Done>
  /** Only the payment gets the category, without a rule. */
  onOnly: (payment: Transaction, category: number) => Promise<Done>
  /** Where people came from; also after saving. */
  onBack: () => void
}
type Props = Actions & {
  /** Undefined while it is being loaded. */
  data?: Data
  error?: string
  onRetry: () => void
}

// Designed in Storybook (Pages/Rule). M4 connects it to the API and gives it a place in router.tsx.
export function RulePage({ data, error, onRetry, ...actions }: Props) {
  if (error) return <LoadFailed message={error} onRetry={onRetry} />
  if (!data) return <Loading />
  return <RuleWizard {...data} {...actions} />
}

function RuleWizard({ payment, rule, category: start, categories, recent, accounts, people, ...actions }: Data & Actions) {
  const { onPreview, onSave, onOnly, onBack } = actions
  const { t, i18n } = useTranslation()
  const phone = usePhone()
  const { page, move, show } = usePages<'rule' | 'check'>('rule')
  const views = useCategories(categories)
  // Words that were pressed and lines that were filled in are kept apart: a line must not turn into a
  // pressed word while people type in it.
  const [pressed, setPressed] = useState<Condition[]>(() => (payment ? startConditions(payment) : []))
  const [lines, setLines] = useState<Condition[]>(
    () => rule?.conditions ?? (payment ? [] : [{ kind: 'text', place: 'any', fit: 'contains', words: [] }]),
  )
  const [category, setCategory] = useState(rule?.category ?? start)
  const [name, setName] = useState(rule?.name ?? '')
  const [extras, setExtras] = useState<Extras>({ except: [], manual: false, before: [] })
  const [pending, setPending] = useState<'save' | 'only'>()
  const [error, setError] = useState<string>()
  useTint(category === undefined ? undefined : views.get(category)?.color)

  const conditions = [...pressed, ...lines].filter(isComplete)
  const draft: RuleDraft = { name: name.trim() || undefined, conditions, category }
  const { preview, problem, waiting } = usePreview(draft, onPreview)

  const accountOf = (id: number) => {
    const account = accounts.find((a) => a.id === id)
    return account ? accountName(account, people, t) : ''
  }
  const view = category === undefined ? undefined : views.get(category)
  const payee = payment && (payment.who || payment.description || t('transactions.noName'))
  const changes = preview ? countChanges(preview, extras) : 0
  const lost = preview?.matches.filter((m) => m.group === 'lost').length ?? 0
  const empty = conditions.length === 0
  const missing = empty ? t('rules.needCondition') : view ? undefined : t('rules.needCategory')

  async function send(what: 'save' | 'only', save: () => Promise<Done>, words: (done: Done) => string) {
    setPending(what)
    setError(undefined)
    try {
      const done = await save()
      const undo = () => void done.undo().catch((failed: Error) => toast.error(failed.message))
      toast.success(words(done), { id: 'category', action: { label: t('common.undo'), onClick: undo } })
      onBack()
    } catch (failed) {
      setError((failed as Error).message)
      setPending(undefined)
    }
  }

  function saveRule() {
    if (missing) return setError(missing)
    void send(
      'save',
      () => onSave(draft, extras),
      (done) => `${t(rule ? 'rules.saved' : 'rules.created')} ${t('rules.updated', { count: done.changed })}`,
    )
  }

  const title = t(rule ? 'rules.changeTitle' : 'rules.new')
  const text = payment ? (
    <>
      <span className="wrap-anywhere">{payee}</span>
      <br />
      {formatDate(payment.date, i18n.language)} · {formatMoney(payment.amount, i18n.language)}
    </>
  ) : (
    t(rule ? 'rules.changeText' : 'rules.newText')
  )
  const headline = empty
    ? t('rules.lookFor')
    : changes === 0
      ? lost
        ? t('rules.willLose', { count: lost })
        : t('rules.noChanges')
      : view
        ? t('rules.willGet', { count: changes, category: view.name })
        : t('rules.willFit', { count: changes })

  const form = (
    <div className="flex w-full max-w-md flex-col gap-8">
      <section aria-label={t('rules.which')} className="flex flex-col gap-4">
        <h3 className="font-medium">{t(payment ? 'rules.whichWords' : 'rules.which')}</h3>
        {payment && <WordPicker payment={payment} conditions={pressed} onChange={setPressed} />}
        <ConditionList
          conditions={lines}
          onChange={setLines}
          accounts={accounts.filter((a) => !a.archived).map((a) => ({ id: a.id, name: accountOf(a.id) }))}
          payment={payment}
        />
      </section>
      <CategoryField
        label={t('rules.then')}
        placeholder={t('transactions.chooseCategory')}
        categories={categories}
        recent={recent}
        first={payment && payment.amount > 0 ? 'income' : 'spending'}
        value={category}
        onValueChange={(value) => typeof value === 'number' && setCategory(value)}
      />
      {rule && (
        <TextField
          label={t('rules.name')}
          hint={t('rules.nameHint')}
          required={false}
          autoComplete="off"
          placeholder={ruleName({ conditions }, view?.name, { t, language: i18n.language, accountOf })}
          value={name}
          onValueChange={setName}
        />
      )}
    </div>
  )
  const back = (onClick: () => void) => (
    <Button type="button" variant="ghost" className="-mb-2 -ml-4 lg:-mb-4" onClick={onClick}>
      <ArrowLeftIcon aria-hidden />
      {t('common.back')}
    </Button>
  )
  const buttons = (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={!!pending} onClick={saveRule}>
          {pending === 'save' && <Spinner aria-hidden />}
          {t(rule ? 'common.save' : 'rules.create')}
        </Button>
        {/* Nothing to do when it has this category already. */}
        {payment && category !== undefined && category !== payment.category && (
          <Button
            type="button"
            variant="secondary"
            disabled={!!pending}
            onClick={() =>
              void send(
                'only',
                () => onOnly(payment, category),
                () => t('transactions.chosen', { name: payee, category: view?.path }),
              )
            }
          >
            {pending === 'only' && <Spinner aria-hidden />}
            {t('rules.only')}
          </Button>
        )}
      </div>
      <FormError message={error} />
    </div>
  )
  const result = (
    <div aria-busy={waiting}>
      {problem ? (
        <FormError message={problem} />
      ) : empty ? (
        <p className="text-muted-foreground">{t(payment ? 'rules.lookForWords' : 'rules.lookForHint')}</p>
      ) : preview ? (
        <RulePreview preview={preview} categories={views} extras={extras} onExtras={setExtras} />
      ) : (
        <Rows label={t('rules.checking')} />
      )}
    </div>
  )

  if (phone) {
    const check = page === 'check'
    return (
      <Columns
        side={
          <>
            {back(() => (check ? show('rule', -1) : onBack()))}
            <StepTitle
              page={page}
              move={move}
              title={check ? headline : title}
              text={check ? t('rules.checkText') : text}
            />
          </>
        }
      >
        <GrowingPanel page={page}>
          <Slide key={page} move={move} order={2} className="flex flex-col gap-8">
            {check ? (
              <>
                {buttons}
                {result}
              </>
            ) : (
              <>
                {form}
                <div className="flex flex-col gap-3">
                  <FormError message={error} />
                  <Button
                    type="button"
                    className="self-start"
                    onClick={() => {
                      setError(missing)
                      if (!missing) show('check')
                    }}
                  >
                    {t('common.continue')}
                  </Button>
                </div>
              </>
            )}
          </Slide>
        </GrowingPanel>
      </Columns>
    )
  }
  return (
    <Columns
      still
      side={
        <>
          {back(onBack)}
          <StepTitle page="rule" move={move} title={title} text={text} />
          {form}
        </>
      }
    >
      <Panel className="flex flex-col gap-8">
        <div className="flex flex-col gap-5">
          <p aria-live="polite" className="min-h-8 text-2xl tracking-tight text-balance wrap-break-word">
            {(preview || empty) && headline}
          </p>
          {buttons}
        </div>
        {result}
      </Panel>
    </Columns>
  )
}

/** Asks again a moment after the last change; an answer that comes too late is dropped. */
function usePreview(draft: RuleDraft, onPreview: Actions['onPreview']) {
  const [answer, setAnswer] = useState<{ question: string; preview?: Preview; problem?: string }>({ question: '' })
  const question = JSON.stringify([draft.conditions, draft.category])
  const empty = draft.conditions.length === 0
  const ask = useRef(() => onPreview(draft))
  const first = useRef(true)
  useEffect(() => {
    ask.current = () => onPreview(draft)
  })

  useEffect(() => {
    if (empty) return
    let wanted = true
    const timer = setTimeout(
      () => {
        first.current = false
        ask.current().then(
          (preview) => wanted && setAnswer({ question, preview }),
          (problem: Error) => wanted && setAnswer({ question, problem: problem.message }),
        )
      },
      first.current ? 0 : PAUSE,
    )
    return () => {
      wanted = false
      clearTimeout(timer)
    }
  }, [question, empty])

  return { ...answer, preview: empty ? undefined : answer.preview, waiting: !empty && answer.question !== question }
}

function Rows({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-6">
      {['w-48', 'w-36', 'w-52'].map((width) => (
        <div key={width} className="flex items-center gap-4">
          <Skeleton className={`h-5 ${width} max-w-[60%]`} />
          <Skeleton className="ml-auto h-5 w-16" />
        </div>
      ))}
    </div>
  )
}

function Loading() {
  const { t } = useTranslation()
  return (
    <Columns
      side={
        <>
          <Skeleton className="h-12 w-72 max-w-full" />
          <Skeleton className="h-40 w-full max-w-md" />
        </>
      }
    >
      <Panel>
        <Rows label={t('app.loading')} />
      </Panel>
    </Columns>
  )
}
