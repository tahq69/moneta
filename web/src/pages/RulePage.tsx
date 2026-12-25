import { useCanGoBack, useNavigate, useParams, useRouter, useSearch } from '@tanstack/react-router'
import { ArrowLeftIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useAccountActions, useAccounts, usePeople } from '@/api/accounts'
import { useCategoryList } from '@/api/categories'
import { useDebtActions, useDebts } from '@/api/debts'
import { useRuleActions, useRuleNames, useRules } from '@/api/rules'
import { useSeriesActions, useSeriesOverview } from '@/api/series'
import { useTagActions, useTags } from '@/api/tags'
import { fromApi, useTransaction, useTransactionActions } from '@/api/transactions'
import { NotFoundPage } from '@/pages/NotFoundPage'

import { AccountField } from '@/components/AccountField'
import { CategoryField } from '@/components/CategoryField'
import { Columns } from '@/components/Columns'
import { ConditionList } from '@/components/ConditionList'
import { DebtField } from '@/components/DebtField'
import { FormError } from '@/components/FormError'
import { GrowingPanel } from '@/components/GrowingPanel'
import { LoadFailed } from '@/components/LoadFailed'
import { Panel } from '@/components/Panel'
import { RadioList } from '@/components/RadioList'
import { RulePreview } from '@/components/RulePreview'
import { SeriesField } from '@/components/SeriesField'
import { Slide } from '@/components/Slide'
import { StepTitle } from '@/components/StepTitle'
import { TagsField } from '@/components/TagsField'
import { TextField } from '@/components/TextField'
import { WordPicker } from '@/components/WordPicker'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Spinner } from '@/components/ui/spinner'
import { type Account, accountName, type Person } from '@/lib/accounts'
import { type Category, useCategories } from '@/lib/categories'
import { type Debt, DEBT_PARTS, debtColor, debtInText, type DebtTarget, monthlyInterest, partOf, usualPart } from '@/lib/debts'
import { formatDate, formatMoney } from '@/lib/format'
import type { Series } from '@/lib/recurring'
import {
  type Condition,
  countChanges,
  countTagged,
  type Done,
  type Extras,
  isComplete,
  kindOf,
  type Preview,
  type DebtResult,
  type Result,
  type ResultKind,
  resultName,
  type Rule,
  type RuleDraft,
  ruleName,
  startConditions,
  tagNames,
} from '@/lib/rules'
import { type Tag, tagColor, type TagFields } from '@/lib/tags'
import { paymentName, type Transaction, type TransferTarget } from '@/lib/transactions'
import { useAnswer } from '@/lib/useAnswer'
import { usePages } from '@/lib/usePages'
import { usePhone } from '@/lib/usePhone'
import { useTint } from '@/lib/useTint'

/** What a rule can do with its payments. */
const RESULTS: ResultKind[] = ['category', 'transfer', 'debt', 'series', 'tags']

type Data = {
  /** The payment the rule is made from. */
  payment?: Transaction
  /** The rule that is changed. */
  rule?: Rule
  /** Chosen before the page opened. */
  category?: number
  transfer?: TransferTarget
  debt?: DebtResult
  series?: number
  tags?: number[]
  categories: Category[]
  recent: number[]
  debts: Debt[]
  allSeries: Series[]
  /** The tags a rule can add. */
  allTags?: Tag[]
  accounts: Account[]
  people: Person[]
  /** What rules can do so far; all of it when missing. Missing: all of them. */
  results?: ResultKind[]
}
type Actions = {
  /** What the rule would do; nothing is saved. */
  onPreview: (draft: RuleDraft, extras: Extras) => Promise<Preview>
  onSave: (draft: RuleDraft, extras: Extras) => Promise<Done>
  /** Only the payment gets it, without a rule. */
  onOnly: (payment: Transaction, result: Result) => Promise<Done>
  /** Only with tags. */
  onNewTag?: (fields: TagFields) => Promise<Tag>
  /** Where people came from; also after saving. */
  onBack: () => void
}
type Props = Actions & {
  /** Undefined while it is being loaded. */
  data?: Data
  error?: string
  onRetry: () => void
}

/** Categories, transfers and debts so far; the other results come with their milestones. */
const READY: ResultKind[] = ['category', 'transfer', 'debt', 'series', 'tags']

/**
 * The page of a rule on the server: /rules/new (from a payment: ?payment=1&category=2) or /rules/$id. Saving goes back
 * to where people came from.
 */
export function RuleRoute() {
  const { id } = useParams({ strict: false })
  const { t } = useTranslation()
  const search: { payment?: unknown; category?: unknown; debt?: unknown; series?: unknown; tag?: unknown } = useSearch({ strict: false })
  const paymentID = Number(search.payment) || undefined
  const navigate = useNavigate()
  const { history } = useRouter()
  const canGoBack = useCanGoBack()
  const rules = useRules()
  const categories = useCategoryList()
  const accounts = useAccounts()
  const people = usePeople()
  const ruleOf = useRuleNames()
  const one = useTransaction(paymentID)
  const actions = useRuleActions()
  const { choose, transfer } = useTransactionActions(useAccountActions().save)
  const debts = useDebts()
  const debtActions = useDebtActions()
  const recurring = useSeriesOverview()
  const seriesActions = useSeriesActions()
  const tags = useTags()
  const tagActions = useTagActions()
  const queries = [rules, categories, accounts, people, debts, recurring, tags, ...(paymentID ? [one] : [])]
  const failed = queries.find((q) => q.error)?.error
  const rule = id === undefined ? undefined : rules.data?.find((r) => r.id === Number(id))
  const payment = one.data && fromApi(one.data, ruleOf)
  const category = Number(search.category) || undefined
  // From the page of a debt (?debt=1): its payments are what the rule is for.
  const startDebt = debts.data?.debts.find((d) => d.id === Number(search.debt))
  const only = async (x: Transaction, { category: to, transfer: target, debt, series }: Result): Promise<Pick<Done, 'undo'>> => {
    if (typeof series === 'number') return seriesActions.mark(x, series, false)
    if (target !== undefined) return transfer(x, target)
    if (debt) {
      const own = debt.to === 'reference' ? debtInText(debts.data?.debts ?? [], x) : debts.data?.debts.find((d) => d.id === debt.to)
      if (!own) throw new Error(t('rules.groups.unknown'))
      const cents = Math.abs(x.amount)
      const interest = debt.part === 'interest' ? cents : debt.part === 'both' ? Math.min(monthlyInterest(own), cents) : 0
      return debtActions.markPayment(x.id, { id: own.id, interest })
    }
    await choose(x, to)
    return { undo: () => choose({ ...x, category: to }, x.category) }
  }
  if (rules.data && id !== undefined && !rule) return <NotFoundPage />
  return (
    <RulePage
      data={
        rules.data && categories.data && accounts.data && people.data && debts.data && recurring.data && tags.data && (!paymentID || payment)
          ? {
              payment,
              rule,
              category,
              debt: startDebt && { to: startDebt.id, part: usualPart(startDebt) },
              series: Number(search.series) || undefined,
              // From the sheet of a tag (?tag=1): the rule adds it.
              tags: Number(search.tag) ? [Number(search.tag)] : undefined,
              ...categories.data,
              debts: debts.data.debts,
              allSeries: recurring.data.series,
              allTags: tags.data,
              accounts: accounts.data,
              people: people.data,
              results: READY,
            }
          : undefined
      }
      error={failed?.message}
      onRetry={() => void Promise.all(queries.map((q) => q.refetch()))}
      onPreview={(draft, extras) => actions.preview(draft, extras, (rid) => ruleOf(rid) ?? '', rule)}
      onSave={(draft, extras) => actions.save(draft, extras, rule)}
      onNewTag={tagActions.create}
      onOnly={async (x, result) => {
        // Tags come with the result, or alone; the way back takes both back.
        const tagged = result.tags?.length ? await tagActions.set([x.id], result.tags, true) : undefined
        const first = kindOf(result) === 'tags' ? undefined : await only(x, result)
        return {
          changed: 1,
          undo: async () => {
            await first?.undo?.()
            await tagged?.undo()
          },
        }
      }}
      onBack={() => (canGoBack ? history.back() : void navigate({ to: payment ? '/transactions' : '/settings/rules' }))}
    />
  )
}

// Designed in Storybook (Pages/Rule); RuleRoute connects it to the API.
export function RulePage({ data, error, onRetry, ...actions }: Props) {
  if (error) return <LoadFailed message={error} onRetry={onRetry} />
  if (!data) return <Loading />
  return <RuleWizard {...data} {...actions} />
}

function RuleWizard({ payment, rule, categories, recent, debts, allSeries, allTags = [], accounts, people, results: possible = RESULTS, ...props }: Data & Actions) {
  const { onPreview, onSave, onOnly, onNewTag, onBack, ...start } = props
  const { t, i18n } = useTranslation()
  const phone = usePhone()
  const { page, move, show } = usePages<'rule' | 'check'>('rule')
  const views = useCategories(categories)
  const [what, setWhat] = useState<ResultKind>(() => kindOf(rule ?? start))
  const known = payment && debtInText(debts, payment)
  // With "both" one payment a month has everything; otherwise another one brings the interest.
  const split = !!payment?.debt && !!known?.rate && partOf(payment) !== 'both'
  const startWords = (kind: ResultKind) =>
    payment ? startConditions(payment, kind === 'transfer' || kind === 'debt', kind === 'debt' ? known?.reference : undefined, split) : []
  function startLines(kind: ResultKind): Condition[] {
    // Transfers with the same text go from each person to their own savings: so a rule is for one account.
    if (payment) return kind === 'transfer' ? [{ kind: 'account', account: payment.account }] : []
    if (kind === 'series') return [{ kind: 'text', place: 'any', fit: 'contains', words: [] }]
    // From the page of a debt: its payments have the number of its contract, or at least the lender.
    const debt = debts.find((d) => d.id === start.debt?.to)
    const word = debt?.reference || debt?.lender
    return [{ kind: 'text', place: 'any', fit: 'contains', words: word ? [word] : [] }]
  }
  // Words that were pressed and lines that were filled in are kept apart: a line must not turn into a
  // pressed word while people type in it.
  const [pressed, setPressed] = useState<Condition[]>(() => startWords(what))
  const [lines, setLines] = useState<Condition[]>(() => rule?.conditions ?? startLines(what))
  const [category, setCategory] = useState(rule?.category ?? start.category)
  const [other, setOther] = useState(rule?.transfer ?? start.transfer)
  const [debt, setDebt] = useState<DebtTarget | undefined>((rule ?? start).debt?.to ?? known?.id)
  const [part, setPart] = useState((rule ?? start).debt?.part ?? usualPart(known))
  const [series, setSeries] = useState((rule ?? start).series ?? payment?.series ?? 'new')
  const [seriesName, setSeriesName] = useState(payment?.who || payment?.description || '')
  const [tags, setTags] = useState((rule ?? start).tags ?? [])
  const [name, setName] = useState(rule?.name ?? '')
  const [extras, setExtras] = useState<Extras>({ except: [], manual: false, before: [] })
  const [pending, setPending] = useState<'save' | 'only'>()
  const [error, setError] = useState<string>()
  const tagOf = (id: number) => allTags.find((tag) => tag.id === id)
  const firstTag = tagOf(tags[0])
  const tints = {
    category: category === undefined ? undefined : views.get(category)?.color,
    transfer: undefined,
    debt: typeof debt === 'number' ? debtColor(debt) : undefined,
    series: undefined,
    tags: firstTag && tagColor(firstTag),
  }
  useTint(tints[what])

  const conditions = [...pressed, ...lines].filter(isComplete)
  const results: Record<ResultKind, Result> = {
    category: { category },
    transfer: { transfer: other },
    debt: { debt: debt === undefined ? undefined : { to: debt, part } },
    series: { series },
    tags: {},
  }
  const complete = what === 'tags' || Object.values(results[what]).some((value) => value !== undefined)
  // Until something else is chosen the tags wait: alone they would be a rule of another kind.
  const result: Result = complete && what !== 'series' && tags.length ? { ...results[what], tags } : results[what]
  const isNew = what === 'series' && series === 'new'
  const draft: RuleDraft = {
    name: name.trim() || undefined,
    conditions,
    ...result,
    seriesName: isNew ? seriesName.trim() : undefined,
  }
  // The name changes nothing about the payments.
  const question = conditions.length ? JSON.stringify([conditions, result, extras]) : undefined
  const { answer: preview, problem, waiting } = useAnswer(question, () => onPreview(draft, extras))

  const accountOf = (id: number) => {
    const account = accounts.find((a) => a.id === id)
    return account ? accountName(account, people, t) : ''
  }
  const view = category === undefined ? undefined : views.get(category)
  const debtOf = (id: number) => debts.find((d) => d.id === id)?.name ?? ''
  const seriesOf = (id: number) => allSeries.find((s) => s.id === id)?.name ?? ''
  const wording = { t, language: i18n.language, accountOf, debtOf, seriesOf, tagOf: (id: number) => tagOf(id)?.name }
  const given = isNew ? seriesName.trim() || undefined : resultName(result, (id) => views.get(id)?.name, wording)
  const otherOf = ({ transfer }: Transaction) => transfer && resultName({ transfer: transfer.with }, () => undefined, wording)
  const payee = payment && paymentName(payment, t)
  const changes = preview ? countChanges(preview, extras) : 0
  const lost = preview?.matches.filter((m) => m.group === 'lost').length ?? 0
  const empty = conditions.length === 0
  const missing = empty ? t('rules.needCondition') : given === undefined ? t(NEED[what]) : undefined
  // What "only this payment" gives. Without a rule nobody looks for the contract number later.
  const paid = debt === 'reference' ? known?.id : debt
  const only: Result | undefined = what === 'debt' ? (paid === undefined ? undefined : { debt: { to: paid, part } }) : isNew ? undefined : result
  const tagged = preview ? countTagged(preview, extras) : 0
  const hasTags = tags.every((id) => payment?.tags?.some((tag) => tag.id === id))
  const has = {
    category: category === payment?.category && hasTags,
    transfer: other === payment?.transfer?.with && hasTags,
    debt: !!payment?.debt && payment.debt.id === paid && partOf(payment) === part && hasTags,
    series: series === payment?.series,
    tags: hasTags,
  }

  function choose(next: typeof what) {
    if (next === what) return
    // Words that nobody touched yet follow: what tells transfers apart is not what tells shops apart.
    const untouched = payment && same(pressed, startWords(what)) && same(lines, startLines(what))
    if (untouched) {
      setPressed(startWords(next))
      setLines(startLines(next))
    }
    setWhat(next)
  }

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

  // What a payment is and what it is one of are two things: a rule that is there decides about one of them.
  // Payments of debts are among the recurring ones by themselves.
  const choices = possible.filter((value) =>
    rule ? (value === 'series') === (kindOf(rule) === 'series') : start.series ? value === 'series' : value !== 'series' || !payment?.debt,
  )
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
      : given === undefined
        ? t('rules.willFit', { count: changes })
        : what === 'transfer'
          ? t('rules.willMove', { count: changes, account: given })
          : what === 'tags'
            ? t('rules.willTag', { count: changes, tags: given })
            : what === 'category' || what === 'series'
              ? t(what === 'series' ? 'rules.willJoin' : 'rules.willGet', { count: changes, category: given })
              : t(debt === 'reference' ? 'rules.willPayEach' : 'rules.willPay', { count: changes, debt: given })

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
      <section aria-label={t('rules.result')} className="flex flex-col gap-4">
        <div>
          <h3 aria-hidden className="mb-2 font-medium">
            {t('rules.result')}
          </h3>
          <RadioList
            label={t('rules.result')}
            hideLabel
            options={choices.map((value) => ({ value, title: t(`rules.results.${value}`) }))}
            value={what}
            onValueChange={choose}
          />
        </div>
        {what === 'debt' && (
          <>
            <DebtField
              label={t('debts.which')}
              hint={debt === 'reference' ? t('debts.byReferenceHint') : undefined}
              debts={debts}
              reference
              value={debt}
              onValueChange={(next) => {
                setDebt(next)
                setPart(usualPart(debts.find((d) => d.id === next)))
              }}
            />
            <RadioList
              label={t('debts.whatIsIt')}
              options={DEBT_PARTS.map((value) => ({
                value,
                title: t(`debts.parts.${value}`),
                detail: t(value === 'both' ? 'rules.bothHint' : `debts.partHints.${value}`),
              }))}
              value={part}
              onValueChange={setPart}
            />
          </>
        )}
        {what === 'series' && (
          <>
            <SeriesField label={t('recurring.which')} series={allSeries} value={series} onValueChange={setSeries} />
            {isNew && (
              <TextField
                label={t('recurring.name')}
                hint={t('recurring.nameHint')}
                maxLength={40}
                autoComplete="off"
                value={seriesName}
                onValueChange={setSeriesName}
              />
            )}
          </>
        )}
        {what === 'transfer' && (
          <AccountField
            label={t('rules.other')}
            hint={t('transfers.hint')}
            accounts={accounts.filter((a) => a.id !== payment?.account)}
            people={people}
            outside
            value={other}
            onValueChange={setOther}
          />
        )}
        {what === 'category' && (
          <CategoryField
            label={t('transactions.category')}
            placeholder={t('transactions.chooseCategory')}
            categories={categories}
            recent={recent}
            first={payment && payment.amount > 0 ? 'income' : 'spending'}
            value={category}
            onValueChange={(value) => typeof value === 'number' && setCategory(value)}
          />
        )}
        {/* A recurring payment is followed by itself, so it needs no tag. */}
        {what !== 'series' && onNewTag && (
          <TagsField
            label={t(what === 'tags' ? 'settings.tags' : 'rules.alsoTags')}
            hint={t(what === 'tags' ? 'rules.tagsHint' : 'rules.alsoTagsHint')}
            tags={allTags}
            value={tags}
            onValueChange={setTags}
            onNew={onNewTag}
          />
        )}
      </section>
      {rule && (
        <TextField
          label={t('rules.name')}
          hint={t('rules.nameHint')}
          required={false}
          autoComplete="off"
          placeholder={ruleName({ conditions }, given, wording)}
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
        {/* Not before the preview has answered: people save what its numbers say. */}
        <Button type="button" disabled={!!pending || (waiting && !missing)} onClick={saveRule}>
          {pending === 'save' && <Spinner aria-hidden />}
          {t(rule ? 'common.save' : 'rules.create')}
        </Button>
        {/* Nothing to do when it has this already. */}
        {payment && given !== undefined && only && !has[what] && (
          <Button
            type="button"
            variant="secondary"
            disabled={!!pending}
            onClick={() =>
              void send(
                'only',
                () => onOnly(payment, only),
                () =>
                  what === 'transfer'
                    ? t('transfers.saved', { name: payee, account: given })
                    : t('transactions.chosen', {
                        name: payee,
                        category: what === 'debt' ? resultName(only, () => undefined, wording) : what === 'tags' ? given : view?.path,
                      }),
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
  const found = (
    <div aria-busy={waiting}>
      {problem ? (
        <FormError message={problem} />
      ) : empty ? (
        <p className="text-muted-foreground">{t(payment ? 'rules.lookForWords' : 'rules.lookForHint')}</p>
      ) : preview ? (
        <>
          {/* More than the title says: also those that no longer fit and the other sides of transfers. */}
          {!waiting && preview.changed !== undefined && preview.changed !== (changes || lost) && (
            <p className="mb-4 text-pretty">{t('rules.changedInAll', { count: preview.changed })}</p>
          )}
          {tagged > 0 && (
            <p className="mb-4 text-pretty">{t('rules.alsoTagged', { count: tagged, tags: tagNames(tags, wording.tagOf) })}</p>
          )}
          <RulePreview
            preview={preview}
            categories={views}
            kind={what}
            otherOf={otherOf}
            debtOf={debtOf}
            seriesOf={seriesOf}
            extras={extras}
            onExtras={setExtras}
          />
        </>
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
                {found}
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
        {found}
      </Panel>
    </Columns>
  )
}

const NEED = { category: 'rules.needCategory', transfer: 'transfers.need', debt: 'debts.need', series: 'recurring.needName', tags: 'rules.needTags' } as const

const same = (a: Condition[], b: Condition[]) => JSON.stringify(a) === JSON.stringify(b)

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
