import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { type Account, accountName, type Person } from '@/lib/accounts'
import { categoryName, plain } from '@/lib/categories'
import { type Debt, debtInText, monthlyInterest, partOf } from '@/lib/debts'
import {
  type Condition,
  type Done,
  type Extras,
  groupOf,
  kindOf,
  type Match,
  moveItem,
  type Pack,
  pickKey,
  type Picks,
  type Preview,
  type DebtResult,
  type Result,
  resultName,
  type Rule,
  type RuleChanges,
  type RuleDraft,
  ruleName,
  type RuleSuggestion,
} from '@/lib/rules'
import type { Tag } from '@/lib/tags'
import type { DebtLink, Transaction } from '@/lib/transactions'

import { packs as somePacks, rules as someRules } from './fakeRules'
import { link, sideFor } from './fakeTransfers'
import { addTags, setTags, type useFakeTransactions } from './useFakeTransactions'

type Options = {
  rules?: Rule[]
  packs?: Pack[]
  payments: ReturnType<typeof useFakeTransactions>
  debts: Debt[]
  tags: Tag[]
  accounts: Account[]
  people: Person[]
  /** Saving is refused with this message. */
  refuse?: string
}

const soon = () => new Promise((resolve) => setTimeout(resolve, 200))
const tidy = (text = '') => plain(text).replace(/\s+/g, ' ').trim()

export function fits(x: Transaction, conditions: Condition[]) {
  // A line that Moneta added follows the payment on the other side.
  return !x.mirror && conditions.every((c) => {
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

/** Which debt a payment pays, and how much of it is interest. Undefined: no debt has its contract number. */
export function debtFor(x: Transaction, debts: Debt[], { to, part }: DebtResult): DebtLink | undefined {
  const debt = to === 'reference' ? debtInText(debts, x) : debts.find((d) => d.id === to)
  const amount = Math.abs(x.amount)
  return debt && { id: debt.id, interest: part === 'principal' ? 0 : part === 'interest' ? amount : Math.min(amount, monthlyInterest(debt)) }
}

/** Rules and their actions, on a list that lives as long as the story. Stands in for the server. */
export function useFakeRules({ rules: some = someRules, packs: ready = somePacks, payments, debts, tags, accounts, people, refuse }: Options) {
  const { t, i18n } = useTranslation()
  const { transactions, setTransactions } = payments
  const [kept, setRules] = useState(some)
  // A tag that was deleted is gone from the rules too, and so is a rule that gave nothing else. Undo brings both back.
  const saved = kept.flatMap((rule) => {
    if (!rule.tags) return [rule]
    const left = rule.tags.filter((id) => tags.some((tag) => tag.id === id))
    return left.length || kindOf(rule) !== 'tags' ? [{ ...rule, tags: left.length ? left : undefined }] : []
  })
  const [packs, setPacks] = useState(ready)
  const [dismissed, setDismissed] = useState<string[]>([])

  const nameOf = (rule: RuleDraft) => {
    const categoryOf = (id: number) => {
      const to = payments.categories.find((c) => c.id === id)
      return to && categoryName(to, i18n.language)
    }
    const accountOf = (id: number) => {
      const account = accounts.find((a) => a.id === id)
      return account ? accountName(account, people, t) : ''
    }
    const debtOf = (id: number) => debts.find((d) => d.id === id)?.name ?? ''
    const wording = { t, language: i18n.language, accountOf, debtOf, tagOf: (id: number) => tags.find((tag) => tag.id === id)?.name }
    return ruleName(rule, resultName(rule, categoryOf, wording), wording)
  }
  const isBy = ({ by }: Pick<Transaction, 'by'>, id: number) => by?.source === 'rule' && by.id === id
  const isTaggedBy = (x: Transaction, id: number) => !!x.tags?.some((tag) => isBy(tag, id))
  const rules = saved.map((rule) => {
    const isOwn = kindOf(rule) === 'tags' ? isTaggedBy : isBy
    const days = transactions.filter((x) => isOwn(x, rule.id)).map((x) => x.date)
    return { ...rule, payments: days.length, last: days.sort().at(-1) }
  })
  /** It has this already. */
  function has(x: Transaction, { category, transfer, debt }: Result) {
    if (debt) return !!x.debt && x.debt.id === debtFor(x, debts, debt)?.id && partOf(x) === debt.part
    return transfer === undefined ? category !== undefined && x.category === category : x.transfer?.with === transfer
  }
  const decide = (x: Transaction, list: Rule[]) =>
    list.find((r) => r.on && kindOf(r) !== 'tags' && fits(x, r.conditions) && (!r.debt || (x.amount < 0 && debtFor(x, debts, r.debt))))
  /** The payments after one of them got this, or nothing. */
  function hand(list: Transaction[], id: number, { category, transfer, debt }: Result, by?: Transaction['by']) {
    const to = debt ? debtFor(list.find((x) => x.id === id)!, debts, debt) : transfer
    return link(list, id, to, by).map((x) => (x.id === id && to === undefined ? { ...x, category, by } : x))
  }
  /** The payments after each of these got what its rule gives, or nothing. */
  function give(list: Transaction[], changes: Map<number, Rule | undefined>) {
    let next = list
    for (const [id, rule] of changes) {
      const by = rule && { source: 'rule' as const, id: rule.id, rule: nameOf(rule) }
      next = hand(next, id, rule ?? {}, by)
    }
    return next
  }

  const giveTags = (x: Transaction, rule: Rule) =>
    rule.tags && fits(x, rule.conditions) ? addTags(x, rule.tags, { source: 'rule', id: rule.id, rule: nameOf(rule) }) : x
  /** Its tags are off again: they were never chosen by hand, so other rules may still add them. */
  const dropTags = (x: Transaction, id: number, keep: number[] = []) => {
    const left = x.tags?.filter((tag) => !isBy(tag, id) || keep.includes(tag.id))
    return left?.length === x.tags?.length ? x : { ...x, tags: left?.length ? left : undefined }
  }

  /** The rules that go before a new one: the family's own. A changed one stays at its place. */
  function before(old?: Rule) {
    const place = saved.findIndex((r) => (old ? r.id === old.id : r.pack))
    return place < 0 ? saved : saved.slice(0, place)
  }
  function matches(draft: RuleDraft, old?: Rule): Match[] {
    const earlier = before(old)
    if (kindOf(draft) === 'tags') {
      return transactions.flatMap((x): Match[] => {
        if (!fits(x, draft.conditions)) return old && isTaggedBy(x, old.id) ? [{ transaction: x, group: 'lost' }] : []
        if (draft.tags!.every((id) => x.tags?.some((tag) => tag.id === id))) return [{ transaction: x, group: 'same' }]
        return addTags(x, draft.tags!, { source: 'manual' }) === x ? [] : [{ transaction: x, group: 'change' }]
      })
    }
    return transactions.flatMap((transaction): Match[] => {
      const { by } = transaction
      // Money that came in pays no debt back.
      if (draft.debt && transaction.amount > 0) return []
      const side = draft.transfer === undefined ? undefined : sideFor(transactions, transaction, draft.transfer)
      if (!fits(transaction, draft.conditions)) {
        return old && isBy(transaction, old.id) ? [{ transaction, group: 'lost' }] : []
      }
      const debt = draft.debt && debtFor(transaction, debts, draft.debt)
      if (draft.debt && !debt) return [{ transaction, group: 'unknown' }]
      if (has(transaction, draft)) return [{ transaction, group: 'same', side, debt: transaction.debt }]
      if (by?.source === 'manual') return [{ transaction, group: 'manual', side, debt }]
      const winner = decide(transaction, earlier)
      if (winner) return [{ transaction, group: 'other', rule: { id: winner.id, name: nameOf(winner) }, side, debt }]
      return [{ transaction, group: 'change', side, debt }]
    })
  }

  /** Names that got the same category by hand at least three times, when no rule gives it. */
  function suggestions(): RuleSuggestion[] {
    // Recurring ones are left out only here: the invented family chose all of them by hand, and the list would be long.
    const all = [...transactions, ...payments.older].filter((x) => x.who && !x.series && !x.transfer && !x.debt)
    return [...new Set(all.map((x) => x.who!))].flatMap((who): RuleSuggestion[] => {
      const own = all.filter((x) => x.who === who)
      const chosen = own.filter((x) => x.by?.source === 'manual')
      const counts = chosen.map(({ category }) => ({ category, count: chosen.filter((x) => x.category === category).length }))
      const best = counts.toSorted((a, b) => b.count - a.count)[0]
      if (!best || best.count < 3 || best.count < chosen.length * 0.75 || dismissed.includes(who)) return []
      const payment = own.find((x) => transactions.includes(x))
      if (!payment || saved.some((r) => r.on && r.category === best.category && fits(payment, r.conditions))) return []
      const changes = transactions.filter((x) => own.includes(x) && x.category === undefined).length
      return [{ key: who, words: `“${who}”`, category: best.category, payment: payment.id, byHand: best.count, changes }]
    })
  }

  async function answer() {
    await soon()
    if (refuse) throw new Error(refuse)
  }
  /** Puts everything in place, with a way back. */
  function put(nextRules: Rule[], changes = new Map<number, Rule | undefined>(), retag = (x: Transaction) => x): Done {
    const other = transactions.filter((x) => !changes.has(x.id) && retag(x) !== x).length
    setRules(nextRules)
    setTransactions(give(transactions, changes).map(retag))
    return {
      changed: changes.size + other,
      undo: async () => {
        await soon()
        setRules(kept)
        setTransactions(transactions)
      },
    }
  }
  /** What running all rules again gives to which payment. */
  const changesOfAll = () =>
    transactions.flatMap((x) => {
      const rule = x.by?.source === 'manual' || x.by?.source === 'match' ? undefined : decide(x, saved)
      return rule && !has(x, rule) ? [{ x, rule }] : []
    })

  return {
    rules,
    packs,
    suggestions: suggestions(),
    nameOf: (id?: number) => {
      const rule = saved.find((r) => r.id === id)
      return rule && nameOf(rule)
    },
    async onPreview(draft: RuleDraft, old?: Rule, extras?: Extras): Promise<Preview> {
      await soon()
      const gets = (x: Transaction) => fits(x, draft.conditions) && addTags(x, draft.tags!, { source: 'manual' }) !== x
      const tagged = draft.tags && kindOf(draft) !== 'tags' ? transactions.filter(gets).map((x) => x.id) : undefined
      const found = matches(draft, old)
      // As the server counts them: what changes, what no longer fits and the other sides of transfers.
      const changing = found.flatMap((m) => {
        if (m.group === 'lost') return [m.transaction.id]
        if (!extras || groupOf(m, extras) !== 'change' || extras.except.includes(m.transaction.id)) return []
        return typeof m.side === 'object' ? [m.transaction.id, m.side.id] : [m.transaction.id]
      })
      return { checked: transactions.length, matches: found, tagged, changed: extras && new Set(changing).size }
    },
    async onSave(draft: RuleDraft, extras: Extras, old?: Rule) {
      await answer()
      const rule: Rule = {
        id: old?.id ?? Math.max(0, ...saved.map((r) => r.id)) + 1,
        on: old?.on ?? true,
        pack: old?.pack,
        payments: 0,
        ...draft,
      }
      const others = saved.filter((r) => r.id !== rule.id)
      const place = Math.min(before(old).length, ...extras.before.map((id) => others.findIndex((r) => r.id === id)))
      const retag = (x: Transaction) => {
        const left = dropTags(x, rule.id, fits(x, rule.conditions) ? rule.tags : [])
        return extras.except.includes(x.id) ? left : giveTags(left, rule)
      }
      const changes = kindOf(rule) === 'tags' ? [] : matches(draft, old).flatMap((match): [number, Rule | undefined][] => {
        const { id } = match.transaction
        if (match.group === 'lost') return [[id, decide(match.transaction, others)]]
        return groupOf(match, extras) === 'change' && !extras.except.includes(id) ? [[id, rule]] : []
      })
      return put([...others.slice(0, place), rule, ...others.slice(place)], new Map(changes), retag)
    },
    async onOnly({ id }: Transaction, result: Result) {
      await answer()
      const { tags: more = [] } = result
      const next = kindOf(result) === 'tags' ? transactions : hand(transactions, id, result, { source: 'manual' })
      const tagsOf = (x: Transaction) => [...new Set([...(x.tags ?? []).map((tag) => tag.id), ...more])]
      setTransactions(next.map((x) => (x.id === id && more.length ? setTags(x, tagsOf(x)) : x)))
      return {
        changed: 1,
        undo: async () => {
          await soon()
          setTransactions(transactions)
        },
      }
    },
    /** A payment is sorted again as if nobody had chosen. */
    async onRelease({ id }: Transaction) {
      await answer()
      const rule = decide(transactions.find((x) => x.id === id)!, saved)
      const { category, transfer, debt } = rule ?? {}
      return { category, transfer, debt, ...put(saved, new Map([[id, rule]])) }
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
        const own = transactions.filter((x) => isBy(x, id))
        if (clear) {
          const retag = (x: Transaction) =>
            isTaggedBy(x, id) ? others.filter((r) => r.on).reduce(giveTags, dropTags(x, id)) : x
          return put(others, new Map(own.map((x) => [x.id, decide(x, others)])), retag)
        }
        const byHand = { source: 'manual' as const }
        return put(others, undefined, (x) => {
          if (!isBy(x, id) && !isTaggedBy(x, id)) return x
          const tags = x.tags?.map((tag) => (isBy(tag, id) ? { ...tag, by: byHand } : tag))
          return { ...x, tags, by: isBy(x, id) ? byHand : x.by }
        })
      },
      async onDismiss({ key }: RuleSuggestion) {
        await answer()
        setDismissed([...dismissed, key])
        return {
          undo: async () => {
            await soon()
            setDismissed(dismissed)
          },
        }
      },
      async onAddPacks(picks: Picks) {
        await answer()
        const first = Math.max(0, ...saved.map((r) => r.id)) + 1
        const added = packs.flatMap((pack) =>
          pack.rules.flatMap((rule) => {
            const category = picks[pickKey(pack, rule)]
            const { conditions, debt, transfer } = rule
            if (category === undefined) return []
            const result = category === 'debt' ? { debt } : category === 'transfer' ? { transfer } : { category }
            return [{ conditions, ...result, pack: pack.name }]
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
          const gets = (x: Transaction) =>
            changes.some((c) => c.rule.id === rule.id && c.x === x) || (rule.on && giveTags(x, rule) !== x)
          const own = transactions.filter(gets)
          const { category, transfer, debt, tags: more } = rule
          return own.length ? [{ id: rule.id, name: nameOf(rule), category, transfer, debt, tags: more, payments: own }] : []
        })
      },
      async onApplyAll() {
        await answer()
        const retag = (x: Transaction) => saved.filter((r) => r.on).reduce(giveTags, x)
        return put(saved, new Map(changesOfAll().map(({ x, rule }) => [x.id, rule])), retag)
      },
    },
  }
}
