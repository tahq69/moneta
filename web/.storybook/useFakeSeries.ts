import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { SeriesAnswer } from '@/components/SeriesNote'
import { type Account, accountName, type Person } from '@/lib/accounts'
import type { Debt } from '@/lib/debts'
import {
  type Dated,
  type Due,
  EVERY,
  type Every,
  type NewSeries,
  type Pattern,
  type Series,
  type SeriesDetails,
  type SeriesFields,
  type SeriesGuess,
  type SeriesKind,
  type SeriesOverview,
  slackOf,
  stepDate,
  type Suggestion,
} from '@/lib/recurring'
import {
  type Condition,
  type Done,
  type Extras,
  groupOf,
  type Match,
  type Preview,
  type Result,
  type Rule,
  type RuleDraft,
  ruleName,
  startConditions,
} from '@/lib/rules'
import { moveMonth, type Transaction } from '@/lib/transactions'

import { olderDebtPayments, TODAY } from './fakeDebts'
import { type FakeSeries, series as someSeries, seriesRules as someRules } from './fakeSeries'
import { fits } from './useFakeRules'
import type { useFakeTransactions } from './useFakeTransactions'

type Options = {
  series?: FakeSeries[]
  today?: string
  payments: ReturnType<typeof useFakeTransactions>
  debts: Debt[]
  accounts: Account[]
  people: Person[]
  /** Saving is refused with this message. */
  refuse?: string
}
type Link = Pick<Transaction, 'series' | 'seriesBy'>

const soon = () => new Promise((resolve) => setTimeout(resolve, 200))
const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 864e5
const middle = (list: number[]) => list.toSorted((a, b) => a - b)[Math.floor(list.length / 2)]
const oldestFirst = (a: Dated, b: Dated) => a.date.localeCompare(b.date)
const datedOf = ({ date, amount }: Transaction): Dated => ({ date, amount: Math.abs(amount) })
const kindOf = ({ amount, transfer }: Transaction): SeriesKind => (transfer ? 'move' : amount > 0 ? 'in' : 'out')
const LENGTH: Record<Every, number> = { week: 7, twoWeeks: 14, month: 30.4, twoMonths: 61, quarter: 91, halfYear: 182, year: 365 }
/** Another price, and not only some cents. */
const isOther = (a: number, b: number) => Math.abs(a - b) >= 50 && Math.abs(a - b) >= b * 0.03

/** How often these come, when most of the gaps between them are alike. */
export function patternOf(list: Dated[], today: string): Pattern | undefined {
  const payments = list.toSorted(oldestFirst)
  if (payments.length < 3) return undefined
  const gaps = payments.slice(1).map((p, i) => days(payments[i].date, p.date))
  const every = EVERY.find((e) => Math.abs(LENGTH[e] - middle(gaps)) <= slackOf(e))
  if (!every || gaps.filter((gap) => Math.abs(gap - LENGTH[every]) <= slackOf(every)).length < gaps.length * 0.75) return undefined
  const last = payments.at(-1)!
  const changes = payments.slice(1).filter((p, i) => isOther(p.amount, payments[i].amount)).length
  const varies = changes > gaps.length / 2
  let next = stepDate(last.date, every)
  while (next < today) next = stepDate(next, every)
  return { every, next, varies, amount: varies ? middle(payments.map((p) => p.amount)) : last.amount }
}

/** All days between two, on which it is due. */
function daysOf({ next, every }: Pick<SeriesFields, 'next' | 'every'>, from: string, to: string) {
  const list: string[] = []
  const first = Math.floor(days(next, from) / LENGTH[every]) - 1
  for (let i = first; stepDate(next, every, i) <= to; i++) {
    const day = stepDate(next, every, i)
    if (day >= from) list.push(day)
  }
  return list
}

/** What the payments say about a recurring payment. */
function look(one: FakeSeries, own: Transaction[], today: string): Series {
  const { skipped = [], answered, ...fields } = one
  const { every, next, amount, varies, ended } = fields
  const slack = slackOf(every)
  const last = own.at(-1)
  const cameOn = (day: string) => skipped.includes(day) || own.some((x) => Math.abs(days(day, x.date)) <= slack)
  const from = last ? stepDate(last.date, every, -1) : stepDate(today, every, -1)
  const open = daysOf(one, from, stepDate(today, every, 2)).filter((day) => !cameOn(day) && (!last || day > last.date))
  const missing = last && open.findLast((day) => days(day, today) > slack)
  const coming = open.find((day) => days(day, today) <= slack) ?? next
  const stopped = last && days(last.date, today) > 2 * LENGTH[every] + slack && !(answered && answered >= last.date)
  // The first of the payments at the end that all have another amount than the expected one.
  const firstOther = own.findLastIndex((x) => !isOther(Math.abs(x.amount), amount)) + 1
  const other = !varies && firstOther < own.length && !(answered && answered >= last!.date) ? own[firstOther] : undefined
  return {
    ...fields,
    next: coming,
    category: own.findLast((x) => x.category !== undefined)?.category,
    since: own[0]?.date,
    last: last && datedOf(last),
    missing: ended || stopped ? undefined : missing,
    change: ended
      ? undefined
      : stopped
        ? { kind: 'stopped', last: last.date }
        : other && { kind: 'price', from: amount, to: Math.abs(last!.amount), on: other.date },
  }
}

/** Recurring payments, their rules and their actions, on lists that live as long as the story. Stands in for the server. */
export function useFakeSeries({ series: some = someSeries, today = TODAY, payments, debts, accounts, people, refuse }: Options) {
  const { t, i18n } = useTranslation()
  const { transactions, older, setTransactions, setOlder } = payments
  const [list, setList] = useState(some)
  const [rules, setRules] = useState(() => someRules.filter((r) => some.some((s) => s.id === r.series)))
  const [dismissed, setDismissed] = useState<string[]>([])

  const all = [...transactions, ...older].filter((x) => !x.mirror).toSorted(oldestFirst)
  const ownOf = (id: number) => all.filter((x) => x.series === id)
  const series = list.map((one) => look(one, ownOf(one.id), today))

  const accountOf = (id: number) => {
    const account = accounts.find((a) => a.id === id)
    return account ? accountName(account, people, t) : ''
  }
  const wording = { t, language: i18n.language, accountOf, debtOf: () => '' }
  const nameOf = (rule: RuleDraft, names = list) => ruleName(rule, names.find((s) => s.id === rule.series)?.name, wording)
  const isBy = (x: Transaction, id: number) => x.seriesBy?.source === 'rule' && x.seriesBy.id === id
  const counted = rules.map((rule) => {
    const own = all.filter((x) => isBy(x, rule.id))
    return { ...rule, payments: own.length, last: own.at(-1)?.date }
  })

  async function answer() {
    await soon()
    if (refuse) throw new Error(refuse)
  }
  /** Puts everything in place, with a way back. */
  function put(next: { list?: FakeSeries[]; rules?: Rule[]; links?: Map<number, Link>; dismissed?: string[] }): Done {
    const { links } = next
    const relink = (some: Transaction[]) =>
      some.map((x) => (links?.has(x.id) ? { ...x, series: undefined, seriesBy: undefined, ...links.get(x.id) } : x))
    setList(next.list ?? list)
    setRules(next.rules ?? rules)
    setDismissed(next.dismissed ?? dismissed)
    setTransactions(relink(transactions))
    setOlder(relink(older))
    return {
      changed: links?.size ?? 0,
      undo: async () => {
        await soon()
        setList(list)
        setRules(rules)
        setDismissed(dismissed)
        setTransactions(transactions)
        setOlder(older)
      },
    }
  }
  const nextId = () => Math.max(0, ...list.map((s) => s.id)) + 1
  const nextRule = () => Math.max(40, ...rules.map((r) => r.id)) + 1
  const byRule = (rule: Rule, names = list): Link => ({
    series: rule.series as number,
    seriesBy: { source: 'rule', id: rule.id, rule: nameOf(rule, names) },
  })
  const decide = (x: Transaction, some: Rule[]) => some.find((r) => r.on && !x.debt && fits(x, r.conditions))
  const onlyPayday = (fields: SeriesFields, id: number) => (s: FakeSeries) =>
    fields.payday && s.id !== id ? { ...s, payday: false } : s

  /** A new one, and the rule that finds its payments. */
  function create(fields: SeriesFields, conditions?: Condition[], also?: Transaction) {
    const id = nextId()
    const names = [...list.map(onlyPayday(fields, id)), { ...fields, id }]
    const links = new Map<number, Link>()
    const rule = conditions && { id: nextRule(), on: true, payments: 0, series: id, conditions }
    if (rule) {
      for (const x of all) if (x.series === undefined && !x.debt && fits(x, conditions)) links.set(x.id, byRule(rule, names))
    }
    if (also) links.set(also.id, rule && fits(also, conditions) ? byRule(rule, names) : { series: id, seriesBy: { source: 'manual' } })
    return put({ list: names, rules: rule ? [...rules, rule] : rules, links })
  }

  function dueOf(month: string): Due[] {
    const [first, end] = [`${month}-01`, `${month}-31`]
    const dues = series.flatMap((one): Due[] => {
      const { id, name, kind, category, account, every, amount, varies, payday, since, last, ended, change } = one
      const seed = list.find((s) => s.id === id)!
      const own = ownOf(id)
      const taken = new Set<number>()
      return daysOf(seed, first, end).flatMap((date): Due[] => {
        const payment = own.find((x) => !taken.has(x.id) && Math.abs(days(date, x.date)) <= slackOf(every))
        if (payment) taken.add(payment.id)
        const over = (since && date < since) || (ended && date > ended) || (change?.kind === 'stopped' && date > last!.date)
        if (!payment && over) return []
        // One that did not come, but the next ones did, is no longer waited for.
        const gone = seed.skipped?.includes(date) || (last && last.date > date)
        const paid = payment && datedOf(payment)
        return [
          {
            key: `${id}/${date}`,
            series: id,
            name,
            kind,
            category,
            account,
            date: paid?.date.startsWith(month) ? paid.date : date,
            amount,
            about: varies,
            state: payment ? 'paid' : gone ? 'skipped' : days(date, today) > slackOf(every) ? 'late' : 'due',
            paid,
            payday,
          },
        ]
      })
    })
    const paidBack = [...olderDebtPayments, ...transactions.filter((x) => x.debt)]
    const own = debts.flatMap((debt): Due[] => {
      const { id, name, payment: amount, day, closed } = debt
      const date = `${month}-${String(day).padStart(2, '0')}`
      const rows = paidBack.filter((x) => x.debt!.id === id && x.date.startsWith(month))
      if (closed && rows.length === 0) return []
      const paid = rows.length ? { date: rows[0].date, amount: rows.reduce((sum, x) => sum - x.amount, 0) } : undefined
      const state = paid ? 'paid' : days(date, today) > slackOf('month') ? 'late' : 'due'
      return [{ key: `debt/${id}/${date}`, debt: id, name, kind: 'out', date: paid?.date ?? date, amount, about: false, state, paid }]
    })
    return [...dues, ...own]
  }

  function suggestions(): Suggestion[] {
    const free = all.filter((x) => x.series === undefined && !x.transfer && !x.debt && x.who)
    return [...new Set(free.map((x) => x.who!))].flatMap((who): Suggestion[] => {
      const own = free.filter((x) => x.who === who)
      const last = own.at(-1)!
      const pattern = patternOf(own.map(datedOf), today)
      if (!pattern || dismissed.includes(who) || days(last.date, today) > 1.5 * LENGTH[pattern.every]) return []
      const { account, category } = last
      return [{ ...pattern, key: who, name: who, kind: kindOf(last), category, account, payments: own.map(datedOf) }]
    })
  }

  // ---- Rules: the same wizard as for the others ----

  function matches(draft: RuleDraft, old?: Rule): Match[] {
    const place = rules.findIndex((r) => r.id === old?.id)
    const earlier = place < 0 ? rules : rules.slice(0, place)
    return all.toReversed().flatMap((transaction): Match[] => {
      if (transaction.debt) return []
      if (!fits(transaction, draft.conditions)) {
        return old && isBy(transaction, old.id) ? [{ transaction, group: 'lost' }] : []
      }
      if (transaction.series !== undefined && transaction.series === draft.series) return [{ transaction, group: 'same' }]
      if (transaction.seriesBy?.source === 'manual') return [{ transaction, group: 'manual' }]
      const winner = decide(transaction, earlier)
      if (winner) return [{ transaction, group: 'other', rule: { id: winner.id, name: nameOf(winner) } }]
      return [{ transaction, group: 'change' }]
    })
  }
  const patternFor = ({ conditions }: RuleDraft) =>
    patternOf(all.filter((x) => !x.debt && fits(x, conditions)).map(datedOf), today)

  return {
    today,
    series,
    rules: counted,
    overview(month = today.slice(0, 7)): SeriesOverview {
      const months = Array.from({ length: 8 }, (_, i) => moveMonth(today.slice(0, 7), i - 6))
      return { today, month, months, dues: dueOf(month), series, suggestions: suggestions() }
    },
    details(id: number): SeriesDetails | undefined {
      const one = series.find((s) => s.id === id)
      return one && { today, series: one, payments: ownOf(id).toReversed(), rules: counted.filter((r) => r.series === id) }
    },
    pageActions: {
      async onAdd({ words, ...fields }: NewSeries) {
        await answer()
        create(fields, words ? [{ kind: 'text', place: 'any', fit: 'contains', words: [words] }] : undefined)
      },
      async onAccept({ key, name, kind, every, next, amount, varies, account }: Suggestion) {
        await answer()
        const conditions: Condition[] = [{ kind: 'text', place: 'who', fit: 'contains', words: [key] }]
        return create({ name, kind, every, next, amount, varies, account }, conditions)
      },
      async onDismiss({ key }: Suggestion) {
        await answer()
        return put({ dismissed: [...dismissed, key] })
      },
    },
    async onAnswer({ id, change, last }: Series, value: SeriesAnswer) {
      await answer()
      const news: Record<SeriesAnswer, Partial<FakeSeries>> = {
        accept: change?.kind === 'price' ? { amount: change.to } : {},
        once: { answered: last?.date },
        ended: { ended: last?.date },
        goesOn: { answered: last?.date },
      }
      return put({ list: list.map((s) => (s.id === id ? { ...s, ...news[value] } : s)) })
    },
    actionsOf: (id: number) => ({
      async onSave(fields: SeriesFields) {
        await answer()
        put({ list: list.map(onlyPayday(fields, id)).map((s) => (s.id === id ? { ...s, ...fields } : s)) })
      },
      async onEnded(ended: boolean) {
        await answer()
        const change = { ended: ended ? today : undefined, answered: today }
        return put({ list: list.map((s) => (s.id === id ? { ...s, ...change } : s)) })
      },
      async onDelete() {
        await answer()
        const links = new Map(ownOf(id).map((x): [number, Link] => [x.id, {}]))
        return put({ list: list.filter((s) => s.id !== id), rules: rules.filter((r) => r.series !== id), links })
      },
      async onSkip() {
        await answer()
        const { missing } = series.find((s) => s.id === id)!
        return put({ list: list.map((s) => (s.id === id ? { ...s, skipped: [...(s.skipped ?? []), missing!] } : s)) })
      },
      async onToggleRule({ id: rule }: Rule, on: boolean) {
        await answer()
        setRules(rules.map((r) => (r.id === rule ? { ...r, on } : r)))
      },
      async onDeleteRule({ id: rule }: Rule, clear: boolean) {
        await answer()
        const now: Link = clear ? {} : { series: id, seriesBy: { source: 'manual' } }
        const links = new Map(all.filter((x) => isBy(x, rule)).map((x): [number, Link] => [x.id, now]))
        return put({ rules: rules.filter((r) => r.id !== rule), links })
      },
    }),
    /** What the list of payments can say about one of them. */
    paymentActions: {
      async onGuessSeries(payment: Transaction): Promise<SeriesGuess> {
        await soon()
        const conditions = startConditions(payment, !!payment.transfer)
        const alike = (x: Transaction) => kindOf(x) === kindOf(payment) && !x.debt && fits(x, conditions)
        const dated = all.filter((x) => x.id === payment.id || alike(x)).map(datedOf)
        return { payments: dated, pattern: patternOf(dated, today), looksFor: conditions.flatMap((c) => (c.kind === 'text' ? c.words.map((word) => `“${word}”`) : [])).join(', ') }
      },
      async onSeries(payment: Transaction, to: number | SeriesFields, alike: boolean): Promise<Done> {
        await answer()
        const conditions = alike ? startConditions(payment, !!payment.transfer) : undefined
        if (typeof to !== 'number') return create(to, conditions, payment)
        const links = new Map<number, Link>([[payment.id, { series: to, seriesBy: { source: 'manual' } }]])
        if (!conditions) return put({ links })
        const rule: Rule = { id: nextRule(), on: true, payments: 0, series: to, conditions }
        for (const x of all) {
          if (x.id === payment.id || (x.series === undefined && !x.debt && fits(x, conditions))) links.set(x.id, byRule(rule))
        }
        return put({ rules: [...rules, rule], links })
      },
      async onNotSeries({ id }: Transaction) {
        await answer()
        return put({ links: new Map([[id, {}]]) })
      },
    },
    // The same three that useFakeRules has.
    async onPreview(draft: RuleDraft, old?: Rule): Promise<Preview> {
      await soon()
      return { checked: all.length, matches: matches(draft, old), pattern: patternFor(draft) }
    },
    async onSave({ seriesName, ...draft }: RuleDraft, extras: Extras, old?: Rule): Promise<Done> {
      await answer()
      const isNew = draft.series === 'new'
      const id = isNew ? nextId() : (draft.series as number)
      const changes = matches(draft, old)
      const first = changes.find((m) => m.group === 'change')?.transaction
      const unsure: Pattern = {
        every: 'month',
        next: stepDate(first?.date ?? today, 'month'),
        amount: Math.abs(first?.amount ?? 0),
        varies: false,
      }
      const kind = first ? kindOf(first) : 'out'
      const added = { ...(patternFor(draft) ?? unsure), id, name: seriesName!, kind, account: first?.account }
      const names: FakeSeries[] = isNew ? [...list, added] : list
      const rule: Rule = { payments: 0, ...draft, id: old?.id ?? nextRule(), on: old?.on ?? true, series: id }
      const others = rules.filter((r) => r.id !== rule.id)
      const place = old ? rules.findIndex((r) => r.id === old.id) : others.length
      const at = Math.min(place, ...extras.before.map((x) => others.findIndex((r) => r.id === x)))
      const links = new Map<number, Link>()
      for (const match of changes) {
        const { id: payment } = match.transaction
        if (match.group === 'lost') {
          const other = decide(match.transaction, others)
          links.set(payment, other ? byRule(other) : {})
        } else if (groupOf(match, extras) === 'change' && !extras.except.includes(payment)) {
          links.set(payment, byRule(rule, names))
        }
      }
      return put({ list: names, rules: [...others.slice(0, at), rule, ...others.slice(at)], links })
    },
    async onOnly({ id }: Transaction, { series: to }: Result): Promise<Done> {
      await answer()
      return put({ links: new Map([[id, { series: to as number, seriesBy: { source: 'manual' } }]]) })
    },
  }
}
