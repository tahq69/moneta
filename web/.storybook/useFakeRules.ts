import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { categoryName, plain } from '@/lib/categories'
import {
  type Condition,
  type Done,
  type Extras,
  groupOf,
  type Match,
  moveItem,
  type Pack,
  pickKey,
  type Picks,
  type Preview,
  type Rule,
  type RuleChanges,
  type RuleDraft,
  ruleName,
} from '@/lib/rules'
import type { Transaction } from '@/lib/transactions'

import { packs as somePacks, rules as someRules } from './fakeRules'
import type { useFakeTransactions } from './useFakeTransactions'

type Options = {
  rules?: Rule[]
  packs?: Pack[]
  payments: ReturnType<typeof useFakeTransactions>
  /** Saving is refused with this message. */
  refuse?: string
}

const soon = () => new Promise((resolve) => setTimeout(resolve, 200))
const tidy = (text = '') => plain(text).replace(/\s+/g, ' ').trim()

function fits(x: Transaction, conditions: Condition[]) {
  return conditions.every((c) => {
    if (c.kind === 'direction') return (c.direction === 'in') === x.amount > 0
    if (c.kind === 'account') return x.account === c.account
    if (c.kind === 'amount') {
      const amount = Math.abs(x.amount)
      if (c.fit === 'between') return amount >= c.amount && amount <= c.to!
      return Math.abs(amount - c.amount) <= (c.fit === 'about' ? c.amount / 10 : 0)
    }
    const text = tidy(c.place === 'any' ? `${x.who ?? ''} ${x.description ?? ''}` : x[c.place])
    return c.words.map(tidy).some((word) => {
      if (!word) return false
      return c.fit === 'is' ? text === word : c.fit === 'starts' ? text.startsWith(word) : text.includes(word)
    })
  })
}

const decide = (x: Transaction, rules: Rule[]) => rules.find((r) => r.on && fits(x, r.conditions))

/** Rules and their actions, on a list that lives as long as the story. Stands in for the server. */
export function useFakeRules({ rules: some = someRules, packs: ready = somePacks, payments, refuse }: Options) {
  const { t, i18n } = useTranslation()
  const { transactions, setTransactions } = payments
  const [saved, setRules] = useState(some)
  const [packs, setPacks] = useState(ready)

  const nameOf = (rule: RuleDraft) => {
    const to = payments.categories.find((c) => c.id === rule.category)
    return ruleName(rule, to && categoryName(to, i18n.language), { t, language: i18n.language, accountOf: () => '' })
  }
  const isBy = (x: Transaction, id: number) => x.by?.source === 'rule' && x.by.id === id
  const rules = saved.map((rule) => {
    const days = transactions.filter((x) => isBy(x, rule.id)).map((x) => x.date)
    return { ...rule, payments: days.length, last: days.sort().at(-1) }
  })
  const give = (x: Transaction, rule?: Rule): Transaction => ({
    ...x,
    category: rule?.category,
    by: rule && { source: 'rule', id: rule.id, rule: nameOf(rule) },
  })

  /** The rules that go before a new one: the family's own. A changed one stays at its place. */
  function before(old?: Rule) {
    const place = saved.findIndex((r) => (old ? r.id === old.id : r.pack))
    return place < 0 ? saved : saved.slice(0, place)
  }
  function matches(draft: RuleDraft, old?: Rule): Match[] {
    const earlier = before(old)
    return transactions.flatMap((transaction): Match[] => {
      const { category, by } = transaction
      if (!fits(transaction, draft.conditions)) {
        return old && isBy(transaction, old.id) ? [{ transaction, group: 'lost' }] : []
      }
      if (category !== undefined && category === draft.category) return [{ transaction, group: 'same' }]
      if (by?.source === 'manual') return [{ transaction, group: 'manual' }]
      const winner = decide(transaction, earlier)
      if (winner) return [{ transaction, group: 'other', rule: { id: winner.id, name: nameOf(winner) } }]
      return [{ transaction, group: 'change' }]
    })
  }

  async function answer() {
    await soon()
    if (refuse) throw new Error(refuse)
  }
  /** Puts everything in place, with a way back. */
  function put(nextRules: Rule[], next: Transaction[]): Done {
    setRules(nextRules)
    setTransactions(next)
    return {
      changed: next.filter((x, i) => x.category !== transactions[i].category).length,
      undo: async () => {
        await soon()
        setRules(saved)
        setTransactions(transactions)
      },
    }
  }
  /** What running all rules again gives to which payment. */
  const changesOfAll = () =>
    transactions.flatMap((x) => {
      const rule = x.by?.source === 'manual' ? undefined : decide(x, saved)
      return rule && rule.category !== x.category ? [{ x, rule }] : []
    })

  return {
    rules,
    packs,
    nameOf: (id?: number) => {
      const rule = saved.find((r) => r.id === id)
      return rule && nameOf(rule)
    },
    async onPreview(draft: RuleDraft, old?: Rule): Promise<Preview> {
      await soon()
      return { checked: transactions.length, matches: matches(draft, old) }
    },
    async onSave(draft: RuleDraft, extras: Extras, old?: Rule) {
      await answer()
      const rule: Rule = {
        id: old?.id ?? Math.max(0, ...saved.map((r) => r.id)) + 1,
        on: old?.on ?? true,
        pack: old?.pack,
        payments: 0,
        ...draft,
        category: draft.category!,
      }
      const others = saved.filter((r) => r.id !== rule.id)
      const place = Math.min(before(old).length, ...extras.before.map((id) => others.findIndex((r) => r.id === id)))
      const found = new Map(matches(draft, old).map((m) => [m.transaction.id, m]))
      return put(
        [...others.slice(0, place), rule, ...others.slice(place)],
        transactions.map((x) => {
          const match = found.get(x.id)
          if (match?.group === 'lost') return give(x, decide(x, others))
          const changes = match && groupOf(match, extras) === 'change' && !extras.except.includes(x.id)
          return changes ? give(x, rule) : x
        }),
      )
    },
    async onOnly({ id }: Transaction, category: number) {
      await answer()
      return put(
        saved,
        transactions.map((x) => (x.id === id ? { ...x, category, by: { source: 'manual' } } : x)),
      )
    },
    /** A payment is sorted again as if nobody had chosen. */
    async onRelease({ id }: Transaction) {
      await answer()
      const payment = transactions.find((x) => x.id === id)!
      const next = give(payment, decide(payment, saved))
      setTransactions(transactions.map((x) => (x.id === id ? next : x)))
      return next.category
    },
    listActions: {
      async onToggle({ id }: Rule, on: boolean) {
        await answer()
        setRules(saved.map((r) => (r.id === id ? { ...r, on } : r)))
      },
      async onMove({ id }: Rule, to: number) {
        await answer()
        const from = saved.findIndex((r) => r.id === id)
        setRules(moveItem(saved, from, to))
      },
      async onDelete({ id }: Rule, clear: boolean) {
        await answer()
        const others = saved.filter((r) => r.id !== id)
        return put(
          others,
          transactions.map((x) => {
            if (!isBy(x, id)) return x
            return clear ? give(x, decide(x, others)) : { ...x, by: { source: 'manual' } }
          }),
        )
      },
      async onAddPacks(picks: Picks) {
        await answer()
        const first = Math.max(0, ...saved.map((r) => r.id)) + 1
        const added = packs.flatMap((pack) =>
          pack.rules.flatMap((rule) => {
            const category = picks[pickKey(pack, rule)]
            return category === undefined ? [] : [{ conditions: rule.conditions, category, pack: pack.name }]
          }),
        )
        setRules([...saved, ...added.map((rule, i) => ({ ...rule, id: first + i, on: true, payments: 0 }))])
        setPacks(
          packs.map((pack) => ({
            ...pack,
            news: pack.news && !pack.rules.some((rule) => pickKey(pack, rule) in picks),
            rules: pack.rules.map((rule) => (pickKey(pack, rule) in picks ? { ...rule, state: 'had' } : rule)),
          })),
        )
      },
      async onCheckAll(): Promise<RuleChanges[]> {
        await soon()
        const changes = changesOfAll()
        return saved.flatMap((rule) => {
          const own = changes.filter((c) => c.rule.id === rule.id).map((c) => c.x)
          return own.length ? [{ id: rule.id, name: nameOf(rule), category: rule.category, payments: own }] : []
        })
      },
      async onApplyAll() {
        await answer()
        const changes = new Map(changesOfAll().map(({ x, rule }) => [x.id, rule]))
        return put(
          saved,
          transactions.map((x) => (changes.has(x.id) ? give(x, changes.get(x.id)) : x)),
        )
      },
    },
  }
}
