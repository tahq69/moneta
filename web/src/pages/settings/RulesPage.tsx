import { useNavigate } from '@tanstack/react-router'
import { PlusIcon, SearchXIcon, SparklesIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useAccounts, usePeople } from '@/api/accounts'
import { useCategoryList } from '@/api/categories'
import { useDebts } from '@/api/debts'
import { usePacks, useRuleActions, useRuleNames, useRules, useRuleSuggestions } from '@/api/rules'
import { useTags } from '@/api/tags'
import { ApplyRulesSheet } from '@/components/ApplyRulesSheet'
import { ListRow } from '@/components/ListRow'
import { LoadFailed } from '@/components/LoadFailed'
import { ResultMark } from '@/components/Mark'
import { Message } from '@/components/Message'
import { PacksSheet } from '@/components/PacksSheet'
import { PanelSection } from '@/components/PanelSection'
import { RuleSheet } from '@/components/RuleSheet'
import { RuleSuggestions } from '@/components/RuleSuggestions'
import { SearchField } from '@/components/SearchField'
import { SortableList } from '@/components/SortableList'
import { TagChips } from '@/components/TagChip'
import { TogglePill } from '@/components/TogglePill'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { type Account, accountName, type Person } from '@/lib/accounts'
import { type Category, plain, useCategories } from '@/lib/categories'
import type { Debt } from '@/lib/debts'
import { formatDate } from '@/lib/format'
import {
  describeRule,
  type Done,
  isComplete,
  kindOf,
  moveItem,
  type Pack,
  type Picks,
  resultName,
  type Rule,
  type RuleChanges,
  ruleName,
  type RuleSuggestion,
} from '@/lib/rules'
import type { Tag } from '@/lib/tags'
import { usePhone } from '@/lib/usePhone'

type Data = {
  /** In their order: the first one that fits decides. */
  rules: Rule[]
  packs: Pack[]
  /** What Moneta could do instead of people. */
  suggestions: RuleSuggestion[]
  categories: Category[]
  debts: Debt[]
  tags: Tag[]
  accounts: Account[]
  people: Person[]
}
type Actions = {
  onToggle: (rule: Rule, on: boolean) => Promise<unknown>
  /** The rule goes to this place, from 0. */
  onMove: (rule: Rule, to: number) => Promise<unknown>
  /** `clear`: the payments it sorted lose their category, and other rules may sort them. */
  onDelete: (rule: Rule, clear: boolean) => Promise<Done>
  onAddPacks: (picks: Picks) => Promise<unknown>
  /** What running all rules again would change; nothing is saved. */
  onCheckAll: () => Promise<RuleChanges[]>
  onApplyAll: () => Promise<Done>
  onNew: () => void
  /** Opens the page of a new rule that is filled in already. */
  onMake: (suggestion: RuleSuggestion) => void
  /** Never asked again. */
  onDismiss: (suggestion: RuleSuggestion) => Promise<Pick<Done, 'undo'>>
  onChange: (rule: Rule) => void
  onOpenPayments: (rule: Rule) => void
}
type Props = Actions & {
  /** Undefined while it is being loaded. */
  data?: Data
  error?: string
  onRetry: () => void
}

/** Settings → Rules on the server. */
export function Rules() {
  const navigate = useNavigate()
  const rules = useRules()
  const packs = usePacks()
  const categories = useCategoryList()
  const accounts = useAccounts()
  const people = usePeople()
  const nameOf = useRuleNames()
  const actions = useRuleActions()
  const debts = useDebts()
  const suggestions = useRuleSuggestions()
  const tags = useTags()
  const queries = [rules, packs, categories, accounts, people, debts, suggestions, tags]
  const failed = queries.find((q) => q.error)?.error
  return (
    <RulesPage
      data={
        rules.data && packs.data && categories.data && accounts.data && people.data && debts.data && suggestions.data && tags.data
          ? {
              rules: rules.data,
              packs: packs.data,
              suggestions: suggestions.data,
              categories: categories.data.categories,
              debts: debts.data.debts,
              tags: tags.data,
              accounts: accounts.data,
              people: people.data,
            }
          : undefined
      }
      error={failed?.message}
      onRetry={() => void Promise.all(queries.map((q) => q.refetch()))}
      onToggle={actions.toggle}
      onMove={actions.move}
      onDelete={actions.remove}
      onAddPacks={actions.addPacks}
      onCheckAll={() => actions.checkAll(rules.data ?? [], (id) => nameOf(id) ?? '')}
      onApplyAll={actions.applyAll}
      onNew={() => void navigate({ to: '/rules/new' })}
      onMake={({ payment, category, debt }) =>
        void navigate({ to: '/rules/new', search: { payment, category, debt: typeof debt?.to === 'number' ? debt.to : undefined } })
      }
      onDismiss={actions.dismissSuggestion}
      onChange={({ id }) => void navigate({ to: '/rules/$id', params: { id: String(id) } })}
      onOpenPayments={({ id }) => void navigate({ to: '/transactions', search: { month: 'all', rule: id } })}
    />
  )
}

// Designed in Storybook (Pages/Rules); Rules connects it to the API.
export function RulesPage({ data, error, onRetry, ...actions }: Props) {
  const { t } = useTranslation()
  return (
    <PanelSection title={t('settings.rules')} description={t('rules.description')}>
      {error ? (
        <LoadFailed message={error} onRetry={onRetry} />
      ) : data ? (
        <RuleList {...data} {...actions} />
      ) : (
        <div role="status" aria-label={t('app.loading')} className="flex max-w-2xl flex-col gap-4">
          {['w-40', 'w-56', 'w-48', 'w-36', 'w-52'].map((width) => (
            <div key={width} className="flex items-center gap-4">
              <Skeleton className="size-10 rounded-full" />
              <Skeleton className={`h-5 ${width} max-w-[60%]`} />
            </div>
          ))}
        </div>
      )}
    </PanelSection>
  )
}

const FILTERS = ['all', 'transfers', 'debts', 'tags', 'unused', 'ready'] as const

function RuleList({ rules: saved, packs, suggestions, categories, debts, tags, accounts, people, ...actions }: Data & Actions) {
  const { t, i18n } = useTranslation()
  const phone = usePhone()
  const views = useCategories(categories)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('all')
  // A change shows at once, while it is still being saved.
  const [changed, setChanged] = useState<Rule[]>()
  const [sheet, setSheet] = useState<{ open: boolean; rule?: Rule }>({ open: false })
  // Every opening starts afresh.
  const [more, setMore] = useState<{ open?: 'packs' | 'apply'; time: number }>({ time: 0 })
  const open = (what: 'packs' | 'apply') => setMore(({ time }) => ({ open: what, time: time + 1 }))
  const close = () => setMore(({ time }) => ({ time }))
  const closeRule = () => setSheet((s) => ({ ...s, open: false }))

  const accountOf = (id: number) => {
    const account = accounts.find((a) => a.id === id)
    return account ? accountName(account, people, t) : ''
  }
  const debtOf = (id: number) => debts.find((d) => d.id === id)?.name ?? ''
  const tagsOf = (rule: Rule) => tags.filter((tag) => rule.tags?.includes(tag.id))
  const wording = { t, language: i18n.language, accountOf, debtOf, tagOf: (id: number) => tags.find((tag) => tag.id === id)?.name }
  const givenBy = (rule: Rule) => resultName(rule, (id) => views.get(id)?.name, wording)
  const viewOf = ({ category }: Rule) => (category === undefined ? undefined : views.get(category))
  const nameOf = (rule: Rule) => ruleName(rule, givenBy(rule), wording)

  const rules = changed ?? saved
  const words = plain(search).split(/\s+/).filter(Boolean)
  const isOf: Record<(typeof FILTERS)[number], (rule: Rule) => boolean> = {
    all: () => true,
    transfers: (rule) => kindOf(rule) === 'transfer',
    debts: (rule) => kindOf(rule) === 'debt',
    tags: (rule) => tagsOf(rule).length > 0,
    unused: (rule) => rule.payments === 0,
    ready: (rule) => rule.pack !== undefined,
  }
  // Families without such rules do not need to know about them.
  const filters = FILTERS.filter((value) => !['transfers', 'debts', 'tags'].includes(value) || rules.some(isOf[value]))
  const shown = rules.filter((rule) => {
    const text = plain([nameOf(rule), describeRule(rule, wording, 99), viewOf(rule)?.words ?? givenBy(rule), ...tagsOf(rule).map((tag) => tag.name)].join(' '))
    return words.every((word) => text.includes(word)) && isOf[filter](rule)
  })
  const all = !words.length && filter === 'all'
  const news = packs.filter((pack) => pack.news)
  const current = sheet.rule && (rules.find((r) => r.id === sheet.rule!.id) ?? sheet.rule)

  async function change(next: Rule[], save: () => Promise<unknown>) {
    setChanged(next)
    try {
      await save()
    } catch (problem) {
      toast.error((problem as Error).message)
    } finally {
      setChanged(undefined)
    }
  }
  const toggle = (rule: Rule, on: boolean) =>
    void change(
      rules.map((r) => (r.id === rule.id ? { ...r, on } : r)),
      () => actions.onToggle(rule, on),
    )
  const place = (from: number, to: number) =>
    void change(moveItem(rules, from, to), () => actions.onMove(rules[from], to))

  const undoable = (done: Pick<Done, 'undo'>) => ({
    action: {
      label: t('common.undo'),
      onClick: () => void done.undo().catch((problem: Error) => toast.error(problem.message)),
    },
  })
  async function remove(rule: Rule, clear: boolean) {
    const name = nameOf(rule)
    closeRule()
    try {
      const done = await actions.onDelete(rule, clear)
      toast.success(t('rules.deleted', { name }), undoable(done))
    } catch (problem) {
      toast.error((problem as Error).message)
    }
  }

  async function dismiss(suggestion: RuleSuggestion) {
    try {
      const done = await actions.onDismiss(suggestion)
      toast.success(t('recurring.dismissed', { name: suggestion.words }), undoable(done))
    } catch (problem) {
      toast.error((problem as Error).message)
    }
  }

  const found = suggestions.length > 0 && (
    <section aria-labelledby="suggested" className="my-3">
      <h3 id="suggested" className="mb-5 text-lg font-medium">
        {t('rules.suggestions')}
      </h3>
      <RuleSuggestions
        suggestions={suggestions}
        categories={views}
        debts={debts}
        resultOf={(suggestion) => resultName(suggestion, (id) => views.get(id)?.name, wording) ?? ''}
        onMake={actions.onMake}
        onDismiss={dismiss}
      />
    </section>
  )
  const sheets = (
    <>
      {current && (
        <RuleSheet
          open={sheet.open}
          onClose={closeRule}
          rule={current}
          category={viewOf(current)}
          accountOf={accountOf}
          debts={debts}
          tags={tags}
          first={rules[0]?.id === current.id}
          onToggle={(on) => toggle(current, on)}
          onChange={() => actions.onChange(current)}
          onFirst={() => {
            closeRule()
            place(rules.indexOf(current), 0)
          }}
          onOpenPayments={() => actions.onOpenPayments(current)}
          onDelete={(clear) => void remove(current, clear)}
        />
      )}
      <PacksSheet
        key={`packs-${more.open === 'apply' ? 0 : more.time}`}
        open={more.open === 'packs'}
        onClose={close}
        packs={packs}
        categories={categories}
        onAdd={async (picks) => {
          await actions.onAddPacks(picks)
          close()
          toast.success(t('rules.added', { count: Object.keys(picks).length }), {
            action: { label: t('rules.apply'), onClick: () => open('apply') },
          })
        }}
      />
      <ApplyRulesSheet
        key={`apply-${more.open === 'packs' ? 0 : more.time}`}
        open={more.open === 'apply'}
        onClose={close}
        categories={views}
        accountOf={accountOf}
        debts={debts}
        tags={tags}
        onCheck={actions.onCheckAll}
        onApply={async () => {
          const done = await actions.onApplyAll()
          close()
          toast.success(t('rules.updated', { count: done.changed }), undoable(done))
        }}
      />
    </>
  )
  const buttons = (
    <div className="flex flex-wrap gap-2">
      <Button onClick={actions.onNew}>
        <PlusIcon aria-hidden />
        {t('rules.new')}
      </Button>
      <Button variant="secondary" onClick={() => open('packs')}>
        <SparklesIcon aria-hidden />
        {t('rules.packs')}
      </Button>
      {rules.length > 0 && (
        <Button variant="ghost" onClick={() => open('apply')}>
          {t('rules.applyAll')}
        </Button>
      )}
    </div>
  )

  if (rules.length === 0) {
    return (
      <div className="max-w-2xl">
        <p className="text-lg">{t('rules.empty')}</p>
        <p className="mt-1 mb-6 text-pretty text-muted-foreground">{t('rules.emptyHint')}</p>
        {buttons}
        {found && <div className="mt-8">{found}</div>}
        {sheets}
      </div>
    )
  }
  return (
    <div className="flex max-w-2xl flex-col gap-5">
      {buttons}
      {news.length > 0 && (
        <Message title={t('rules.packNews', { names: news.map((pack) => pack.name).join(', ') })}>
          <Button variant="outline" className="mt-2" onClick={() => open('packs')}>
            {t('rules.packLook')}
          </Button>
        </Message>
      )}
      {found}
      <div className="flex flex-col gap-3">
        <SearchField label={t('rules.search')} value={search} onValueChange={setSearch} />
        <div role="group" aria-label={t('rules.show')} className="flex flex-wrap gap-2">
          {filters.map((value) => (
            <TogglePill key={value} pressed={filter === value} onClick={() => setFilter(value)}>
              {t(`rules.filters.${value}`)}
            </TogglePill>
          ))}
        </div>
      </div>
      {shown.length === 0 ? (
        <p className="flex items-center gap-3 py-4 text-muted-foreground">
          <SearchXIcon aria-hidden className="size-5" />
          {t('common.nothingFound')}
        </p>
      ) : (
        <div>
          <p className="mb-3 text-sm text-pretty text-muted-foreground">
            {t(all ? 'rules.orderHint' : 'rules.orderFixed')}
            {all && rules.some(isOf.tags) && ` ${t('rules.orderTags')}`}
          </p>
          <SortableList items={shown} nameOf={nameOf} onMove={place} fixed={!all || rules.length < 2}>
            {(rule) => (
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1 px-3">
                  <ListRow
                    mark={<ResultMark result={rule} category={viewOf(rule)} debts={debts} tags={tags} />}
                    title={nameOf(rule)}
                    detail={
                      <Detail
                        rule={rule}
                        conditions={describeRule(rule, wording, 5)}
                        tags={kindOf(rule) === 'tags' ? [] : tagsOf(rule)}
                      />
                    }
                    onClick={() => setSheet({ open: true, rule })}
                  />
                </div>
                {!phone && (
                  <Switch
                    aria-label={t('rules.useOne', { name: nameOf(rule) })}
                    checked={rule.on}
                    onCheckedChange={(on) => toggle(rule, on)}
                  />
                )}
              </div>
            )}
          </SortableList>
          <p className="mt-6 text-sm text-pretty text-muted-foreground">{t('rules.seriesElsewhere')}</p>
        </div>
      )}
      {sheets}
    </div>
  )
}

/** How much it does and which tags it adds; what it looks for only when its name does not say it all. */
function Detail({ rule, conditions, tags }: { rule: Rule; conditions: string; tags: Tag[] }) {
  const { t, i18n } = useTranslation()
  const complete = rule.conditions.filter(isComplete)
  const [only] = complete
  const simple =
    !rule.name && complete.length === 1 && only.kind === 'text' && only.fit === 'contains' && only.words.length < 3
  const use = [
    !rule.on && t('rules.off'),
    rule.payments ? t('transactions.found', { count: rule.payments }) : t('rules.unused'),
    rule.last && t('rules.lastOn', { date: formatDate(rule.last, i18n.language) }),
  ]
  return (
    <>
      {!simple && <span className="block wrap-anywhere">{conditions}</span>}
      <span className="block">{use.filter(Boolean).join(' · ')}</span>
      {tags.length > 0 && (
        <span className="mt-1 block text-foreground">
          <TagChips tags={tags} />
        </span>
      )}
    </>
  )
}
