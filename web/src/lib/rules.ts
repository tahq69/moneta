import type { TFunction } from 'i18next'

import type { DebtPart, DebtTarget } from '@/lib/debts'
import { formatMoney } from '@/lib/format'
import type { Pattern } from '@/lib/recurring'
import type { DebtLink, Transaction, TransferTarget } from '@/lib/transactions'

// What the pages of rules show (docs/spec.md §5.3, §5.4, §6.6, §7.1). The pages get these as props; when the
// API of M4 exists, its generated types replace the ones here. The server finds the payments that fit.

/** Where a text is looked for. "any" is the name and what the payment is for, together. */
export const PLACES = ['any', 'who', 'description', 'reference'] as const
export const FITS = ['contains', 'is', 'starts'] as const
export const AMOUNTS = ['is', 'about', 'between'] as const

export type TextCondition = {
  kind: 'text'
  place: (typeof PLACES)[number]
  fit: (typeof FITS)[number]
  /** One of them is enough. */
  words: string[]
}
export type Condition =
  | TextCondition
  | { kind: 'direction'; direction: 'in' | 'out' }
  | { kind: 'account'; account: number }
  /** Cents without a sign. "about" is up to 10% more or less; only "between" has a second one. */
  | { kind: 'amount'; fit: (typeof AMOUNTS)[number]; amount: number; to?: number }

/**
 * What happens with the payments that fit: they get a category, or are transfers, or pay a debt, or belong to a
 * recurring payment ("new": one that is made together with the rule). Only one of them. Tags are different: they can
 * come with any of these, or alone, and every rule that fits adds its own.
 */
export type Result = {
  category?: number
  transfer?: TransferTarget
  debt?: DebtResult
  series?: number | 'new'
  tags?: number[]
}
/** Which debt the payments pay, and what is in them. */
export type DebtResult = { to: DebtTarget; part: DebtPart }

export type ResultKind = keyof Result
/** "tags": it decides nothing else, so it never stands in the way of another rule. */
export const kindOf = ({ series, debt, transfer, category, tags }: Result): ResultKind => {
  if (series !== undefined) return 'series'
  if (debt) return 'debt'
  if (transfer !== undefined) return 'transfer'
  return category === undefined && tags?.length ? 'tags' : 'category'
}

/** What people decide about a rule. All conditions must fit. */
export type RuleDraft = Result & {
  /** Only a name that was typed. Without it a rule is called by what it does, in the language of the page. */
  name?: string
  conditions: Condition[]
  /** How the new recurring payment is called. */
  seriesName?: string
}

/** The order of the list is the order of the rules: the first one that fits decides. */
export type Rule = RuleDraft & {
  id: number
  on: boolean
  /** How many payments it sorted, and the day of the newest: "2026-03-05". */
  payments: number
  last?: string
  /** The name of the ready-made rules it came with. */
  pack?: string
}

/** A payment that fits a rule, and what the rule would do with it. */
export type Match = {
  transaction: Transaction
  /**
   * change: gets the category. same: has it already. manual: has another one, chosen by hand.
   * other: a rule that comes first decides. lost: the rule sorted it, and does not fit it any more.
   * unknown: the rule goes by the contract number, and no debt has the one of this payment.
   */
  group: 'change' | 'same' | 'manual' | 'other' | 'lost' | 'unknown'
  /** The rule that decides now, for "other". */
  rule?: { id: number; name: string }
  /** For a rule about transfers: the payment on the other side. "added": Moneta adds it, "waiting": it may come. */
  side?: Transaction | 'added' | 'waiting'
  /** For a rule about debts: which one, and how much of the payment is interest. */
  debt?: DebtLink
}

export type Preview = {
  /** How many payments were looked at. */
  checked: number
  /** How many payments saving would change. Missing: the rule cannot be saved yet. */
  changed?: number
  matches: Match[]
  /** For a rule that gives tags with something else: the payments that get them, also those that were sorted by hand. */
  tagged?: number[]
  /** For a rule about a recurring payment: how often it seems to come. Missing: nobody can tell yet. */
  pattern?: Pattern
}

/** What to do beyond the rule itself. */
export type Extras = {
  /** Payments that were unticked: they stay as they are this time. */
  except: number[]
  /** Also change payments that were chosen by hand. */
  manual: boolean
  /** Rules that this one goes before. */
  before: number[]
}

/** Where a payment belongs after what was chosen in the preview. */
export function groupOf({ group, rule }: Match, { manual, before }: Pick<Extras, 'manual' | 'before'>): Match['group'] {
  if (group === 'manual' && manual) return 'change'
  if (group === 'other' && rule && before.includes(rule.id)) return 'change'
  return group
}

/** How many payments saving the rule changes. */
export const countChanges = ({ matches }: Preview, extras: Extras) =>
  matches.filter((m) => groupOf(m, extras) === 'change' && !extras.except.includes(m.transaction.id)).length

/** How many payments also get the tags of the rule. */
export const countTagged = ({ tagged = [] }: Preview, { except }: Pick<Extras, 'except'>) =>
  tagged.filter((id) => !except.includes(id)).length

/** What running all rules again would change: the payments that a rule gets, as they are now. */
export type RuleChanges = Result & { id: number; name: string; payments: Transaction[] }

/** What people chose by hand for the same payments again and again: a rule could do it. */
export type RuleSuggestion = Result & {
  key: string
  /** What the rule would look for: "“Garden Café”". */
  words: string
  /** The newest of the payments: the rule is made from it. */
  payment: number
  /** How many were chosen by hand. */
  byHand: number
  /** How many others would get the same now. */
  changes: number
}

/** What saving did, and the way back. */
export type Done = { changed: number; undo: () => Promise<unknown> }

/** One of the ready-made rules. */
export type PackRule = {
  /** Never changes, so a rule that was deleted is not offered as a new one. */
  key: string
  conditions: Condition[]
  /** Undefined: the household deleted that category, or the rule is about debts or transfers. */
  category?: number
  debt?: DebtResult
  /** Ready-made rules know no accounts of the household: their transfers go to one that is not in Moneta. */
  transfer?: 'outside'
  /** had: the household has it. gone: it had it and deleted it. */
  state?: 'had' | 'gone'
}
export type Pack = {
  id: string
  name: string
  /** Only useful with this bank. */
  bank?: string
  /** It was added before, and Moneta has learned new rules since. */
  news?: boolean
  rules: PackRule[]
}

/** The ready-made rules that were chosen, as "pack/key", with the category each one gives. */
export type Picks = Record<string, number | 'debt' | 'transfer' | undefined>
export const pickKey = (pack: Pack, rule: PackRule) => `${pack.id}/${rule.key}`

export const givenBy = (rule: PackRule) => (rule.debt ? ('debt' as const) : rule.transfer ? ('transfer' as const) : rule.category)

/** All rules of these packs that the household does not have and did not delete. */
export const pickAll = (packs: Pack[]): Picks =>
  Object.fromEntries(
    packs.flatMap((pack) => pack.rules.filter((r) => !r.state).map((r) => [pickKey(pack, r), givenBy(r)])),
  )

/** Something is filled in, so payments can be looked for. */
export function isComplete(condition: Condition) {
  if (condition.kind === 'text') return condition.words.some((word) => word.trim())
  if (condition.kind === 'amount') {
    return condition.amount > 0 && (condition.fit !== 'between' || (condition.to ?? 0) >= condition.amount)
  }
  return true
}

// ---- Words of a payment that can be pressed ----

/** A word of a text, and whether a condition looks for it. */
export type Word = { text: string; on: boolean }
export type WordPlace = 'who' | 'description'

const cut = (text = '') => text.trim().split(/\s+/).filter(Boolean)
/** Commas and dots around a phrase are no part of it. */
const tidy = (phrase: string) => phrase.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
const same = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase()

/** Where the phrase stands in the text, in whole words: [first, after the last]. */
function find(words: string[], phrase: string): [number, number] | undefined {
  const length = cut(phrase).length
  for (let i = 0; length && i + length <= words.length; i++) {
    if (same(tidy(words.slice(i, i + length).join(' ')), phrase)) return [i, i + length]
  }
  return undefined
}

/** True for conditions that pressed words can say: such a condition needs no line of its own. */
export function isPressed(condition: Condition, payment: Transaction): condition is TextCondition {
  if (condition.kind !== 'text' || condition.fit !== 'contains' || condition.words.length !== 1) return false
  const { place } = condition
  return (place === 'who' || place === 'description') && !!find(cut(payment[place]), condition.words[0])
}

export function wordsOf(payment: Transaction, place: WordPlace, conditions: Condition[]): Word[] {
  const words = cut(payment[place])
  const spans = conditions
    .filter((c) => isPressed(c, payment))
    .filter((c) => c.place === place)
    .map((c) => find(words, c.words[0])!)
  return words.map((text, i) => ({ text, on: spans.some(([from, to]) => i >= from && i < to) }))
}

/** The conditions that pressed words mean: words that stand together are one phrase. */
function phrases(words: Word[], place: WordPlace): TextCondition[] {
  const runs: string[][] = []
  words.forEach(({ text, on }, i) => {
    if (!on) return
    if (words[i - 1]?.on) runs[runs.length - 1].push(text)
    else runs.push([text])
  })
  return runs
    .map((run) => tidy(run.join(' ')))
    .filter(Boolean)
    .map((phrase) => ({ kind: 'text', place, fit: 'contains', words: [phrase] }))
}

/** Presses a word: it joins the phrase beside it, or leaves. */
export function pressWord(payment: Transaction, place: WordPlace, index: number, conditions: Condition[]): Condition[] {
  const words = wordsOf(payment, place, conditions).map((word, i) => (i === index ? { ...word, on: !word.on } : word))
  const others = conditions.filter((c) => !(isPressed(c, payment) && c.place === place))
  return place === 'who' ? [...phrases(words, place), ...others] : [...others, ...phrases(words, place)]
}

/** The longest part without digits: numbers of shops, contracts and invoices change from payment to payment. */
function steady(words: string[]): [number, number] {
  let best: [number, number] = [0, 0]
  let from = 0
  // Of two parts with as many words, the one with more letters says more.
  const size = ([a, b]: [number, number]) => (b - a) * 1000 + words.slice(a, b).join('').length
  words.forEach((word, i) => {
    if (/\d/.test(word)) from = i + 1
    else if (size([from, i + 1]) > size(best)) best = [from, i + 1]
  })
  return best[1] ? best : [0, words.length]
}

/**
 * What a rule looks for when it is made from a payment: who it was with, or else what it was for. The name
 * on a transfer is often your own, so there it is the other way around.
 * @param contract the number of a debt: when it stands in the payment, nothing tells the debt apart better.
 * @param split the bank takes the interest as a payment of its own, with the same number: the words tell them apart.
 */
export function startConditions(payment: Transaction, transfer = false, contract = '', split = false): Condition[] {
  const numbers = (['description', 'who'] as const).map(
    (place): TextCondition => ({ kind: 'text', place, fit: 'contains', words: [tidy(contract)] }),
  )
  const number = contract ? numbers.find((c) => isPressed(c, payment)) : undefined
  if (number && !split) return [number]
  const [first, second]: WordPlace[] = transfer ? ['description', 'who'] : ['who', 'description']
  const place = payment[first] ? first : second
  const words = cut(payment[place])
  const [from, to] = steady(words)
  const said = phrases(
    words.map((text, i) => ({ text, on: i >= from && i < to })),
    place,
  )
  return number ? [number, ...said] : said
}

// ---- Words about rules ----

export type Wording = {
  t: TFunction
  language: string
  accountOf: (id: number) => string
  debtOf: (id: number) => string
  /** Only where rules of recurring payments are. */
  seriesOf?: (id: number) => string
  tagOf?: (id: number) => string | undefined
}

const short = (words: string[], count: number) =>
  words.length > count ? `${words.slice(0, count).join(', ')} +${words.length - count}` : words.join(', ')

/** "Name: “Corner Shop”". Words that may stand anywhere need no more than themselves. */
export function describeCondition(condition: Condition, { t, language, accountOf }: Wording, count = 4): string {
  switch (condition.kind) {
    case 'text': {
      const words = condition.words.filter((w) => w.trim()).map((w) => `“${w.trim()}”`)
      if (condition.place === 'any' && condition.fit === 'contains') return short(words, count)
      return t(`rules.says.${condition.fit}`, { place: t(`rules.places.${condition.place}`), words: short(words, count) })
    }
    case 'direction':
      return t(`transactions.directions.${condition.direction}`)
    case 'account':
      return accountOf(condition.account)
    case 'amount':
      return t(`rules.saysAmount.${condition.fit}`, {
        amount: formatMoney(condition.amount, language),
        to: formatMoney(condition.to ?? 0, language),
      })
  }
}

export const describeRule = ({ conditions }: Pick<RuleDraft, 'conditions'>, wording: Wording, count?: number) =>
  conditions
    .filter(isComplete)
    .map((c) => describeCondition(c, wording, count))
    .join(' · ')

/** The names of tags: "Car, Mia". */
export const tagNames = (tags: number[] = [], tagOf: Wording['tagOf']) => tags.flatMap((id) => tagOf?.(id) ?? []).join(', ')

/**
 * What the payments of a rule get, in words: the name of the category, the other account, the debt or the recurring
 * payment. Its tags are only named when they are all it gives.
 */
export function resultName(
  { category, transfer, debt, series, tags }: Result,
  nameOf: (category: number) => string | undefined,
  { t, accountOf, debtOf, seriesOf, tagOf }: Pick<Wording, 't' | 'accountOf' | 'debtOf' | 'seriesOf' | 'tagOf'>,
): string | undefined {
  if (series !== undefined) return series === 'new' ? undefined : seriesOf?.(series)
  if (debt) {
    const name = debt.to === 'reference' ? t('debts.byReference') : debtOf(debt.to)
    return debt.part === 'interest' ? t('debts.interestOf', { debt: name }) : name
  }
  if (transfer === 'outside') return t('transfers.outside')
  if (transfer !== undefined) return accountOf(transfer)
  return category === undefined ? tagNames(tags, tagOf) || undefined : nameOf(category)
}

/** Its own name, or what it looks for and what it gives: "Corner Shop → Groceries". */
export function ruleName(rule: RuleDraft, result: string | undefined, wording: Wording): string {
  if (rule.name) return rule.name
  const complete = rule.conditions.filter(isComplete)
  const text = complete.find((c) => c.kind === 'text')
  const words = text?.words.map((w) => w.trim()).filter(Boolean)
  const what = words ? short(words, 2) : describeRule({ conditions: complete.slice(0, 1) }, wording)
  return [what, result].filter(Boolean).join(' → ')
}

/** Moves an item to the place of another one. */
export function moveItem<Item>(items: Item[], from: number, to: number): Item[] {
  const rest = items.filter((_, i) => i !== from)
  return [...rest.slice(0, to), items[from], ...rest.slice(to)]
}
