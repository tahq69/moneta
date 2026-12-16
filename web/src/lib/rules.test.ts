import type { TFunction } from 'i18next'

import {
  type Condition,
  countChanges,
  describeRule,
  kindOf,
  isComplete,
  isPressed,
  type Match,
  moveItem,
  type Pack,
  pickAll,
  pressWord,
  resultName,
  ruleName,
  startConditions,
  type TextCondition,
  wordsOf,
} from './rules'
import type { Transaction } from './transactions'

const payment = (who: string | undefined, description: string): Transaction => ({
  id: 1,
  account: 1,
  date: '2026-11-29',
  who,
  description,
  amount: -1000,
})
const text = (word: string, more: Partial<TextCondition> = {}): Condition => ({
  kind: 'text',
  place: 'who',
  fit: 'contains',
  words: [word],
  ...more,
})
const on = (who: Transaction, place: 'who' | 'description', conditions: Condition[]) =>
  wordsOf(who, place, conditions)
    .filter((w) => w.on)
    .map((w) => w.text)

describe('startConditions', () => {
  it('looks for who the payment was with', () => {
    expect(startConditions(payment('Old Town Bistro', 'Card payment'))).toEqual([text('Old Town Bistro')])
  })

  it('looks first at what a transfer was for: the name is often your own', () => {
    expect(startConditions(payment('Anna', 'To savings, car 2026'), true)).toEqual([
      text('To savings, car', { place: 'description' }),
    ])
    expect(startConditions({ ...payment('Anna', ''), description: undefined }, true)).toEqual([text('Anna')])
  })

  it('leaves numbers out, because they change', () => {
    expect(startConditions(payment('Fuel Stop 24', 'Card payment'))).toEqual([text('Fuel Stop')])
    expect(startConditions(payment(undefined, 'Invoice 4471, loan for the car 2026/11'))).toEqual([
      text('loan for the car', { place: 'description' }),
    ])
  })

  it('looks for the contract number when there is one: nothing tells a debt apart better', () => {
    const loan = payment('Northern Credit', 'Loan NC-5518, principal')
    expect(startConditions(loan, false, 'NC-5518')).toEqual([text('NC-5518', { place: 'description' })])
    // The interest is a payment of its own with the same number.
    expect(startConditions(loan, true, 'NC-5518', true)).toEqual([
      text('NC-5518', { place: 'description' }),
      text('principal', { place: 'description' }),
    ])
    expect(startConditions(loan, false, 'M-77120')).toEqual([text('Northern Credit')])
  })

  it('takes everything when there is nothing but numbers', () => {
    expect(startConditions(payment('1188', ''))).toEqual([text('1188')])
  })

  it('has nothing to look for in a payment without words', () => {
    expect(startConditions(payment(undefined, ''))).toEqual([])
  })
})

describe('words that can be pressed', () => {
  const bistro = payment('Old Town Bistro', 'Order 5512-A, lunch')

  it('shows which words are looked for', () => {
    expect(on(bistro, 'who', [text('old town')])).toEqual(['Old', 'Town'])
    expect(on(bistro, 'description', [text('old town')])).toEqual([])
  })

  it('makes one phrase of words that stand together, and two of others', () => {
    expect(pressWord(bistro, 'who', 1, [text('Old')])).toEqual([text('Old Town')])
    expect(pressWord(bistro, 'who', 1, [text('Old Town Bistro')])).toEqual([text('Old'), text('Bistro')])
  })

  it('leaves commas out and still knows the word again', () => {
    const conditions = pressWord(bistro, 'description', 1, [])
    expect(conditions).toEqual([text('5512-A', { place: 'description' })])
    expect(on(bistro, 'description', conditions)).toEqual(['5512-A,'])
  })

  it('keeps the other conditions', () => {
    const out: Condition = { kind: 'direction', direction: 'out' }
    expect(pressWord(bistro, 'who', 0, [text('Old'), out])).toEqual([out])
  })

  it('cannot say everything with pressed words', () => {
    expect(isPressed(text('Old Town'), bistro)).toBe(true)
    expect(isPressed(text('Old Tow'), bistro)).toBe(false)
    expect(isPressed(text('Old Town', { fit: 'is' }), bistro)).toBe(false)
    expect(isPressed(text('Old Town', { place: 'any' }), bistro)).toBe(false)
    expect(isPressed(text('', { words: ['Old', 'Bistro'] }), bistro)).toBe(false)
  })
})

describe('isComplete', () => {
  it('needs a word or an amount', () => {
    expect(isComplete(text(' '))).toBe(false)
    expect(isComplete(text('Corner'))).toBe(true)
    expect(isComplete({ kind: 'amount', fit: 'is', amount: 0 })).toBe(false)
    expect(isComplete({ kind: 'amount', fit: 'between', amount: 500, to: 100 })).toBe(false)
    expect(isComplete({ kind: 'amount', fit: 'between', amount: 500, to: 900 })).toBe(true)
  })
})

const t = ((key: string, values?: Record<string, string>) =>
  values ? `${key}(${Object.values(values).join('|')})` : key) as unknown as TFunction
const wording = { t, language: 'en', accountOf: () => 'Family account', debtOf: () => 'Car' }

describe('words about rules', () => {
  it('uses the typed name, or else what the rule does', () => {
    expect(ruleName({ name: 'Food', conditions: [text('Corner')] }, 'Groceries', wording)).toBe('Food')
    expect(ruleName({ conditions: [text('Corner')] }, 'Groceries', wording)).toBe('Corner → Groceries')
    expect(ruleName({ conditions: [text('', { words: ['a', 'b', 'c', 'd'] })] }, 'Groceries', wording)).toBe(
      'a, b +2 → Groceries',
    )
    expect(ruleName({ conditions: [{ kind: 'account', account: 1 }] }, 'Groceries', wording)).toBe(
      'Family account → Groceries',
    )
  })

  it('names what the payments get', () => {
    const nameOf = (id: number) => (id === 1 ? 'Groceries' : undefined)
    expect(resultName({ category: 1 }, nameOf, wording)).toBe('Groceries')
    expect(resultName({ transfer: 1 }, nameOf, wording)).toBe('Family account')
    expect(resultName({ transfer: 'outside' }, nameOf, wording)).toBe('transfers.outside')
    expect(resultName({ debt: { to: 1, part: 'both' } }, nameOf, wording)).toBe('Car')
    expect(resultName({ debt: { to: 1, part: 'interest' } }, nameOf, wording)).toBe('debts.interestOf(Car)')
    expect(resultName({ debt: { to: 'reference', part: 'principal' } }, nameOf, wording)).toBe('debts.byReference')
    expect(resultName({ series: 4 }, nameOf, { ...wording, seriesOf: () => 'Internet' })).toBe('Internet')
    // A new one has no name yet that a list could know.
    expect(resultName({ series: 'new' }, nameOf, wording)).toBeUndefined()
    expect(resultName({}, nameOf, wording)).toBeUndefined()
  })

  it('leaves out what is not filled in', () => {
    const conditions: Condition[] = [text(''), { kind: 'direction', direction: 'out' }]
    expect(describeRule({ conditions }, wording)).toBe('transactions.directions.out')
  })
})

it('knows what a rule decides', () => {
  expect(kindOf({ series: 'new' })).toBe('series')
  expect(kindOf({ series: 4 })).toBe('series')
  expect(kindOf({ debt: { to: 1, part: 'both' } })).toBe('debt')
  expect(kindOf({ transfer: 'outside' })).toBe('transfer')
  expect(kindOf({ category: 1 })).toBe('category')
  expect(kindOf({})).toBe('category')
})

describe('describeRule', () => {
  it('says where to look only when it matters', () => {
    expect(describeRule({ conditions: [text('', { place: 'any', words: ['a', 'b', 'c'] })] }, wording, 2)).toBe('“a”, “b” +1')
    expect(describeRule({ conditions: [text('a')] }, wording)).toBe('rules.says.contains(rules.places.who|“a”)')
  })
})

describe('pickAll', () => {
  it('takes what the household does not have and did not delete', () => {
    const pack: Pack = {
      id: 'shops',
      name: 'Shops',
      rules: [
        { key: 'food', conditions: [], category: 1 },
        { key: 'fuel', conditions: [], category: 2, state: 'had' },
        { key: 'toys', conditions: [], state: 'gone' },
        { key: 'gifts', conditions: [] },
        { key: 'loans', conditions: [], debt: { to: 'reference', part: 'principal' } },
      ],
    }
    expect(pickAll([pack])).toEqual({ 'shops/food': 1, 'shops/gifts': undefined, 'shops/loans': 'debt' })
  })
})

describe('countChanges', () => {
  const match = (id: number, group: Match['group'], rule?: number): Match => ({
    transaction: { ...payment('Corner Shop', ''), id },
    group,
    rule: rule ? { id: rule, name: '' } : undefined,
  })
  const preview = {
    checked: 9,
    matches: [match(1, 'change'), match(2, 'change'), match(3, 'same'), match(4, 'manual'), match(5, 'other', 7), match(6, 'other', 8)],
  }

  it('counts what changes, without what was left out', () => {
    expect(countChanges(preview, { except: [], manual: false, before: [] })).toBe(2)
    expect(countChanges(preview, { except: [2, 3], manual: false, before: [] })).toBe(1)
  })

  it('counts payments chosen by hand and those of other rules when people ask for it', () => {
    expect(countChanges(preview, { except: [], manual: true, before: [] })).toBe(3)
    expect(countChanges(preview, { except: [4], manual: true, before: [8] })).toBe(3)
  })
})

describe('moveItem', () => {
  it('moves up and down', () => {
    expect(moveItem(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b'])
    expect(moveItem(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c'])
  })
})
