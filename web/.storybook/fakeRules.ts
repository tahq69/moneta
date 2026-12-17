import type { Condition, Pack, PackRule, Rule, TextCondition } from '@/lib/rules'

import { category } from './fakeTransactions'

// Invented rules of the family in fakeHousehold.ts, and ready-made ones with words of docs/spec.md §10.5.

const looksFor = (words: string[], more: Partial<TextCondition> = {}): Condition => ({
  kind: 'text',
  place: 'any',
  fit: 'contains',
  words,
  ...more,
})
const named = (...words: string[]) => [looksFor(words, { place: 'who' })]

type Seed = Omit<Rule, 'id' | 'on' | 'payments' | 'category' | 'transfer' | 'debt'> & { category: string; on?: boolean }

const SHOPS = 'Latvian shops and services'
const LOANS = 'Swedbank: loans'

const seeds: Seed[] = [
  { conditions: named('Corner Shop'), category: 'Groceries' },
  { conditions: named('Fuel Stop'), category: 'Fuel', tags: [2] },
  { conditions: named('Quick Net'), category: 'Internet' },
  { conditions: named('Harbour Energy', 'Blue Water'), category: 'Utilities' },
  { conditions: named('Streamly'), category: 'Subscriptions', on: false },
  {
    name: 'Rent of the flat',
    conditions: [
      looksFor(['rent'], { place: 'description', fit: 'starts' }),
      { kind: 'account', account: 1 },
      { kind: 'amount', fit: 'about', amount: 520_00 },
    ],
    category: 'Rent / mortgage',
  },
  {
    conditions: [looksFor(['salary'], { place: 'description' }), { kind: 'direction', direction: 'in' }],
    category: 'Salary',
  },
  { conditions: [looksFor(['maxima', 'rimi', 'lidl', 'elvi', 'top!', 'mego', 'aibe'])], category: 'Groceries', pack: SHOPS },
  { conditions: [looksFor(['apotheka', 'aptieka', 'benu', 'euroaptieka'])], category: 'Pharmacy', pack: SHOPS },
  { conditions: [looksFor(['kebab', 'pizza', 'hesburger', 'lido', 'wolt'])], category: 'Cafes and restaurants', pack: SHOPS },
]

/** Transfers say the same every month too: they go by a rule to the account that gets the money. */
const transfers: Rule[] = [
  { words: 'To savings, car', to: 2 },
  { words: 'Policy of Mia', to: 6 },
].map(({ words, to }, i) => ({
  id: 11 + i,
  on: true,
  conditions: [looksFor([words], { place: 'description' }), { kind: 'account', account: 1 }],
  transfer: to,
  payments: 0,
}))

/** One rule for one debt, and two ready-made ones for all loans of a bank. */
const debts: Rule[] = [
  { id: 13, conditions: named('Harbour Leasing'), debt: { to: 1, part: 'both' as const } },
  { id: 14, conditions: [looksFor(['principal'], { place: 'description' })], debt: { to: 'reference' as const, part: 'principal' as const }, pack: LOANS },
  { id: 15, conditions: [looksFor(['interest'], { place: 'description' })], debt: { to: 'reference' as const, part: 'interest' as const }, pack: LOANS },
].map((rule) => ({ on: true, payments: 0, ...rule }))

/** It gives nothing but a tag, so the categories of these payments are none of its business. */
const onlyTags: Rule = { id: 16, on: true, conditions: named('Sunny Days', 'Music School', 'Dolphin Pool'), tags: [3], payments: 0 }

/** The family's own ones, and the ready-made ones after them. Their payments are counted by useFakeRules. */
export const rules: Rule[] = seeds
  .map((seed, i): Rule => ({ on: true, ...seed, id: i + 1, category: category(seed.category), payments: 0 }))
  .toSpliced(7, 0, ...transfers, debts[0], onlyTags)
  .concat(debts.slice(1))

const ready = (key: string, name: string, words: string[]): PackRule => ({
  key,
  conditions: [looksFor(words)],
  category: category(name),
})

const loans: PackRule[] = [
  { key: 'principal', conditions: [looksFor(['aizdevuma pamatsumma'])], debt: { to: 'reference', part: 'principal' } },
  { key: 'interest', conditions: [looksFor(['uzkrātie procenti'])], debt: { to: 'reference', part: 'interest' } },
]

const bankPacks: Pack[] = [
  {
    id: 'swedbank',
    name: 'Swedbank: fees and cash',
    bank: 'Swedbank',
    rules: [
      ready('fees', 'Bank fees', ['komisija', 'mēneša maksa', 'kartes maksa']),
      ready('cash', 'Cash withdrawals', ['naudas izsn', 'cash withdrawal']),
    ],
  },
  {
    id: 'revolut',
    name: 'Revolut: cash and interest',
    bank: 'Revolut',
    rules: [
      ready('cash', 'Cash withdrawals', ['atm withdrawal', 'cash at']),
      ready('interest', 'Savings interest', ['interest paid']),
    ],
  },
]
const shopRules = [
  ready('groceries', 'Groceries', ['maxima', 'rimi', 'lidl', 'elvi', 'top!', 'mego', 'aibe']),
  ready('fuel', 'Fuel', ['circle k', 'neste', 'virši', 'viada']),
  ready('transport', 'Public transport', ['rīgas satiksme', 'pasažieru vilciens']),
  ready('phone', 'Phone', ['bite latvija', 'lmt', 'tele2']),
  ready('utilities', 'Utilities', ['latvenergo', 'elektrum', 'rīgas ūdens', 'gaso']),
  ready('pharmacy', 'Pharmacy', ['apotheka', 'aptieka', 'benu', 'euroaptieka']),
  ready('food', 'Cafes and restaurants', ['kebab', 'pizza', 'hesburger', 'lido', 'wolt']),
  ready('clothing', 'Clothing', ['h&m', 'zara', 'lindex', 'reserved']),
]

/** For a family that starts: nothing was added yet. */
export const newPacks: Pack[] = [...bankPacks, { id: 'loans', name: LOANS, bank: 'Swedbank', rules: loans }, { id: 'shops', name: SHOPS, rules: shopRules }]

const states: Record<string, PackRule['state']> = { groceries: 'had', pharmacy: 'had', food: 'had', clothing: 'gone' }

/** For a family that has some of them, deleted one, and gets new ones with an update. */
export const packs: Pack[] = [
  { id: 'shops', name: SHOPS, news: true, rules: shopRules.map((rule) => ({ ...rule, state: states[rule.key] })) },
  ...bankPacks,
  { id: 'loans', name: LOANS, bank: 'Swedbank', rules: loans.map((rule) => ({ ...rule, state: 'had' })) },
]

/** The category of some rules was deleted: people choose another one. */
export const packsWithoutCategory: Pack[] = newPacks.map((pack) => ({
  ...pack,
  rules: pack.rules.map((rule) => (rule.key === 'cash' ? { ...rule, category: undefined } : rule)),
}))
