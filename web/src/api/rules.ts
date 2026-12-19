import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { type Account, accountName, type Person } from '@/lib/accounts'
import { useCategories } from '@/lib/categories'
import type {
  Condition,
  Done,
  Extras,
  Match,
  Pack,
  Picks,
  Preview,
  Result,
  Rule,
  RuleChanges,
  RuleDraft,
} from '@/lib/rules'
import { resultName, ruleName } from '@/lib/rules'
import type { Transaction, TransferTarget } from '@/lib/transactions'

import { useAccounts, usePeople } from './accounts'
import { CATEGORIES, fromApi as categoryFromApi, TRANSACTIONS, useCategoryList } from './categories'
import { api, unwrap } from './client'
import type { components } from './schema'
import { fromApi as transactionFromApi } from './transactions'

type Schemas = components['schemas']

export const RULES = ['rules'] as const
const PACKS = ['rule-packs'] as const
/** Balances do not change with categories, but accounts list nothing about rules either: these are all that do. */
const CHANGED = [RULES, PACKS, TRANSACTIONS, CATEGORIES] as const

/** Only the fields of its kind, with what the pages expect when one is missing. */
export function toCondition({ kind, place, fit, words, direction, account, amount, to }: Schemas['Condition']): Condition {
  switch (kind) {
    case 'text':
      return { kind, place: place ?? 'any', fit: fit === 'is' || fit === 'starts' ? fit : 'contains', words: words ?? [] }
    case 'direction':
      return { kind, direction: direction ?? 'out' }
    case 'account':
      return { kind, account: account ?? 0 }
    case 'amount':
      return { kind, fit: fit === 'about' || fit === 'between' ? fit : 'is', amount: amount ?? 0, to }
  }
}

const toApi = (conditions: Condition[]) => conditions as Schemas['Condition'][]

/** The API leaves out an own account that is not in Moneta; the pages call it 'outside'. */
const targetOf = (transfer?: Schemas['TransferTo']): TransferTarget | undefined => transfer && (transfer.account ?? 'outside')

const ruleFromApi = ({ category, conditions, name, last, pack, transfer, ...rule }: Schemas['Rule']): Rule => ({
  ...rule,
  name: name || undefined,
  conditions: conditions.map(toCondition),
  category: category || undefined,
  transfer: targetOf(transfer),
  last: last || undefined,
  pack: pack || undefined,
})

/** A ready-made rule is known by its key inside its pack; the server says "pack/key". */
const packFromApi = ({ id, name, bank, news, rules }: Schemas['Pack']): Pack => ({
  id,
  name,
  bank: bank || undefined,
  news: news || undefined,
  rules: rules.map(({ key, conditions, category, transfer, state }) => ({
    key: key.slice(id.length + 1),
    conditions: conditions.map(toCondition),
    category: category || undefined,
    transfer,
    state,
  })),
})

export function useRules() {
  return useQuery({
    queryKey: RULES,
    queryFn: async () => (await unwrap(api.GET('/api/rules'))).rules.map(ruleFromApi),
  })
}

export function usePacks() {
  return useQuery({
    queryKey: PACKS,
    queryFn: async () => (await unwrap(api.GET('/api/rule-packs'))).packs.map(packFromApi),
  })
}

/** The ready-made rules for the first run, with the ready-made categories: nothing exists yet. */
export function useSetupPacks() {
  return useQuery({
    queryKey: ['setup-rule-packs'],
    queryFn: async () => {
      const { packs, categories } = await unwrap(api.GET('/api/setup/rule-packs'))
      return {
        packs: packs.map(packFromApi),
        categories: categories.map(categoryFromApi),
      }
    },
    staleTime: Infinity,
  })
}

/** What a rule is called: its own name, or what it looks for and what it gives. Undefined until the rules are here. */
export function useRuleNames() {
  const { t, i18n } = useTranslation()
  const rules = useRules()
  const categories = useCategoryList()
  const accounts = useAccounts()
  const people = usePeople()
  const views = useCategories(categories.data?.categories ?? [])
  return (id?: number) => {
    const rule = rules.data?.find((r) => r.id === id)
    if (!rule) return undefined
    const wording = wordingOf(t, i18n.language, accounts.data ?? [], people.data ?? [])
    return ruleName(rule, resultName(rule, (c) => views.get(c)?.name, wording), wording)
  }
}

const wordingOf = (t: ReturnType<typeof useTranslation>['t'], language: string, accounts: Account[], people: Person[]) => ({
  t,
  language,
  accountOf: (id: number) => {
    const account = accounts.find((a) => a.id === id)
    return account ? accountName(account, people, t) : ''
  },
  debtOf: () => '',
})

/** A rule makes transfers or gives a category; debts and recurring payments come with their milestones. */
const toFields = ({ name, conditions, category, transfer }: RuleDraft) =>
  transfer === undefined
    ? { name, conditions: toApi(conditions), category }
    : { name, conditions: toApi(conditions), transfer: { account: transfer === 'outside' ? undefined : transfer } }

export function useRuleActions() {
  const queryClient = useQueryClient()
  const changed = async <T>(call: Promise<T>) => {
    const result = await call
    // Also the lists not on screen: the page people go back to after saving must not show the old categories first.
    await Promise.all(CHANGED.map((queryKey) => queryClient.invalidateQueries({ queryKey, refetchType: 'all' })))
    return result
  }
  const undo = (id: number) => () => changed(unwrap(api.POST('/api/undo/{id}', { params: { path: { id } } })))
  const done = async (call: Promise<Schemas['DoneBody']>): Promise<Done & { rule?: number }> => {
    const { changed: count, undo: id, rule } = await changed(call)
    return { changed: count, undo: undo(id), rule }
  }

  return {
    /**
     * What a rule would do. `nameOf` names the rules that decide now.
     * @param old the rule that is changed. @param payment the one it is made from: always looked at.
     */
    async preview(draft: RuleDraft, nameOf: (id: number) => string, old?: Rule, payment?: Transaction): Promise<Preview> {
      const { checked, matches } = await unwrap(
        api.POST('/api/rules/preview', { body: { ...toFields(draft), rule: old?.id, payment: payment?.id } }),
      )
      return {
        checked,
        matches: matches.map(
          ({ transaction, group, rule, side, sideKind }): Match => ({
            transaction: transactionFromApi(transaction, nameOf),
            group,
            rule: rule ? { id: rule, name: nameOf(rule) } : undefined,
            side: side ? transactionFromApi(side, nameOf) : sideKind,
          }),
        ),
      }
    },
    save: (draft: RuleDraft, { except, manual, before }: Extras, old?: Rule) => {
      const body = { ...toFields(draft), except, manual, before }
      return done(
        old
          ? unwrap(api.PUT('/api/rules/{id}', { params: { path: { id: old.id } }, body }))
          : unwrap(api.POST('/api/rules', { body })),
      )
    },
    toggle: ({ id }: Rule, on: boolean) => changed(unwrap(api.PUT('/api/rules/{id}/on', { params: { path: { id } }, body: { on } }))),
    move: ({ id }: Rule, position: number) =>
      changed(unwrap(api.PUT('/api/rules/{id}/position', { params: { path: { id } }, body: { position } }))),
    remove: ({ id }: Rule, clear: boolean) =>
      done(unwrap(api.DELETE('/api/rules/{id}', { params: { path: { id }, query: { clear } } }))),
    /** Those of debts come with M6. */
    addPacks: (picks: Picks) =>
      changed(
        unwrap(
          api.POST('/api/rule-packs', {
            body: {
              picks: Object.entries(picks).map(([key, category]) => ({ key, category: typeof category === 'number' ? category : undefined })),
            },
          }),
        ),
      ),
    /** What running all rules again would change, with the rules as they are. */
    async checkAll(rules: Rule[], nameOf: (id: number) => string): Promise<RuleChanges[]> {
      const { rules: changes } = await unwrap(api.GET('/api/rules/check'))
      return changes.flatMap(({ rule, transactions }) => {
        const own = rules.find((r) => r.id === rule)
        if (!own) return []
        const { id, category, transfer } = own
        return [{ id, name: nameOf(id), category, transfer, payments: transactions.map((x) => transactionFromApi(x, nameOf)) }]
      })
    },
    applyAll: () => done(unwrap(api.POST('/api/rules/apply'))),
    /** Rules may sort the payment again. Answers with what it has now. */
    async release({ id }: Transaction): Promise<Result & Pick<Done, 'undo'>> {
      const { category, transfer, undo: undoID } = await changed(
        unwrap(api.POST('/api/transactions/{id}/release', { params: { path: { id } } })),
      )
      return { category: category || undefined, transfer: targetOf(transfer), undo: undo(undoID) }
    },
  }
}
