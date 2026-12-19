import type { Category, CategoryKind } from '@/lib/categories'
import type { CategoryIconName } from '@/lib/categoryIcons'
import type { TagLink } from '@/lib/tags'
import type { TaxRule } from '@/lib/tax'
import type { Transaction } from '@/lib/transactions'

import { recentDebtPayments } from './fakeDebts'

// The categories Moneta starts with (docs/spec.md §10.4) and invented payments of the family in fakeHousehold.ts.

type Seed = [en: string, lv: string, ru: string, icon: CategoryIconName, color?: number, inside?: Seed[]]

const SPENDING: Seed[] = [
  ['Groceries', 'Pārtika', 'Продукты', 'basket', 3],
  ['Housing', 'Mājoklis', 'Жильё', 'house', 1, [
    ['Utilities', 'Komunālie maksājumi', 'Коммунальные услуги', 'energy'],
    ['Rent / mortgage', 'Īre / hipotēka', 'Аренда / ипотека', 'key'],
    ['Repairs', 'Remonts', 'Ремонт', 'hammer'],
  ]],
  ['Transport', 'Transports', 'Транспорт', 'car', 5, [
    ['Fuel', 'Degviela', 'Топливо', 'fuel'],
    ['Parking', 'Autostāvvietas', 'Парковка', 'parking'],
    ['Car maintenance', 'Auto apkope', 'Обслуживание авто', 'wrench'],
    ['Public transport', 'Sabiedriskais transports', 'Общественный транспорт', 'bus'],
  ]],
  ['Phone and subscriptions', 'Sakari un abonementi', 'Связь и подписки', 'phone', 2, [
    ['Phone', 'Telefons', 'Телефон', 'phone'],
    ['Internet', 'Internets', 'Интернет', 'wifi'],
    ['Subscriptions', 'Abonementi', 'Подписки', 'tv'],
  ]],
  ['Health', 'Veselība', 'Здоровье', 'heart', 7, [
    ['Pharmacy', 'Aptieka', 'Аптека', 'pill'],
    ['Doctors', 'Ārsti', 'Врачи', 'stethoscope'],
  ]],
  ['Insurance', 'Apdrošināšana', 'Страхование', 'shield', 4],
  ['Children', 'Bērni', 'Дети', 'child', 6],
  ['Cafes and restaurants', 'Kafejnīcas un restorāni', 'Кафе и рестораны', 'food', 8],
  ['Entertainment', 'Izklaide', 'Развлечения', 'film', 4],
  ['Clothing', 'Apģērbs', 'Одежда', 'shirt', 5],
  ['Beauty and care', 'Skaistumkopšana', 'Красота и уход', 'scissors', 6],
  ['Home and household', 'Mājsaimniecība', 'Дом и быт', 'sofa', 2],
  ['Gifts', 'Dāvanas', 'Подарки', 'gift', 8],
  ['Cash withdrawals', 'Skaidras naudas izņemšana', 'Снятие наличных', 'cash', 7],
  ['Bank fees', 'Bankas komisijas', 'Банковские комиссии', 'bank', 1],
  ['Debt interest', 'Parādu procenti', 'Проценты по долгам', 'percent', 3],
  ['Taxes and fees', 'Nodokļi un nodevas', 'Налоги и пошлины', 'receipt', 6],
  ['Other', 'Cits', 'Прочее', 'shapes', 4],
]
const INCOME: Seed[] = [
  ['Salary', 'Alga', 'Зарплата', 'work', 3],
  ['Benefits', 'Pabalsti', 'Пособия', 'hands', 5],
  ['Refunds', 'Atmaksas', 'Возвраты', 'return', 1],
  ['Savings interest', 'Noguldījumu procenti', 'Проценты по вкладам', 'piggy', 4],
  ['Other income', 'Citi ienākumi', 'Прочие доходы', 'coins', 7],
]

function plant(seeds: Seed[], kind: CategoryKind, first: number) {
  const list: Category[] = []
  const add = (seed: Seed, color: number, parent?: number) => {
    const [en, lv, ru, icon, , inside = []] = seed
    const id = first + list.length
    list.push({ id, names: { en, lv, ru }, kind, parent, icon, color, payments: 0, rules: 0 })
    for (const child of inside) add(child, color, id)
  }
  for (const seed of seeds) add(seed, seed[4] ?? 1)
  return list
}

/** Medicines do not count, so the pharmacy is not here. Of what children cost only some does. */
const TAX: Record<string, TaxRule> = { Doctors: 'health', Children: 'ask' }

const own: Category = { id: 201, names: { lv: 'Makšķerēšana' }, kind: 'spending', icon: 'shapes', color: 7, payments: 0, rules: 0 }

/** What a count of the cash found, and nobody remembers. */
const notRecorded: Category = {
  id: 202,
  names: { en: 'Cash, not recorded', lv: 'Skaidra nauda, nav pierakstīta', ru: 'Наличные, не записано' },
  kind: 'spending',
  icon: 'coins',
  color: 7,
  payments: 0,
  rules: 0,
}

/** The last one was made by the family and has a name in one language only. */
export const categories: Category[] = [...plant(SPENDING, 'spending', 1), notRecorded, ...plant(INCOME, 'income', 101), own]
  .map((c) =>
    ['Groceries', 'Fuel', 'Internet', 'Utilities', 'Salary', 'Pharmacy'].includes(c.names.en ?? '') ? { ...c, rules: c.names.en === 'Groceries' ? 2 : 1 } : c,
  )
  .map((c) => (TAX[c.names.en ?? ''] ? { ...c, tax: TAX[c.names.en ?? ''] } : c))

/** The id of a category by its English name. */
export function category(name: string) {
  const found = categories.find((c) => c.names.en === name)
  if (!found) throw new Error(`no category ${name}`)
  return found.id
}

type Row = [day: string, account: number, who: string, what: string, cents: number, category?: string, more?: Partial<Transaction>]

/** Who is sorted by which rule of fakeRules.ts. Everything else with a category was chosen by hand. */
const SORTED: Record<string, [id: number, rule: string]> = {
  'Corner Shop': [1, 'Corner Shop → Groceries'],
  'Fuel Stop 24': [2, 'Fuel Stop → Fuel'],
  'Quick Net': [3, 'Quick Net → Internet'],
  'Harbour Energy': [4, 'Harbour Energy, Blue Water → Utilities'],
  'Blue Water': [4, 'Harbour Energy, Blue Water → Utilities'],
  'Parkside Flats': [6, 'Rent of the flat'],
  'Northwind Ltd': [7, 'salary → Salary'],
  'Riverside Works': [7, 'salary → Salary'],
}
/** Which of them are recurring payments of fakeSeries.ts, by who gets the money or, for savings, by the text. */
export const SERIES_OF: Record<string, number> = {
  'Parkside Flats': 1,
  'Harbour Energy': 2,
  'Blue Water': 3,
  'Quick Net': 4,
  Streamly: 5,
  'City Transport': 6,
  'Sunny Days Kindergarten': 7,
  'Steady Insurance': 8,
  'Safe Roof Insurance': 9,
  'Fit Club': 10,
  'Garages Riverside': 11,
  'Music School No 3': 12,
  'Northwind Ltd': 13,
  'Riverside Works': 14,
  'State Social Agency': 15,
  'To savings, car': 16,
  'Dolphin Pool': 17,
}
const seriesOf = (text: string): Partial<Transaction> =>
  SERIES_OF[text] ? { series: SERIES_OF[text], seriesBy: { source: 'rule', id: 20 + SERIES_OF[text], rule: text } } : {}

function chosenBy(who: string): Transaction['by'] {
  const found = SORTED[who]
  return found ? { source: 'rule', id: found[0], rule: found[1] } : { source: 'manual' }
}

/** Which of them have a tag of fakeTags.ts, by who or, for money that only moved, by the text. The rest by hand. */
const TAG_OF: Record<string, [tag: number, rule?: [id: number, rule: string]]> = {
  'Fuel Stop 24': [2, SORTED['Fuel Stop 24']],
  'Good Garage': [2],
  'Steady Insurance': [2],
  'Garages Riverside': [2],
  'Harbour Leasing': [2],
  'Sunny Days Kindergarten': [3, [16, 'Sunny Days, Music School +1 → Mia']],
  'Music School No 3': [3, [16, 'Sunny Days, Music School +1 → Mia']],
  'Dolphin Pool': [3, [16, 'Sunny Days, Music School +1 → Mia']],
  'Little Feet Shoes': [3],
  'Cinema Riverside': [3],
  'Policy of Mia': [3],
}
function tagsOf({ who = '', description = '', mirror }: Transaction): TagLink[] | undefined {
  const [tag, rule] = TAG_OF[who] ?? TAG_OF[description] ?? []
  if (!tag || mirror) return undefined
  return [{ id: tag, by: rule ? { source: 'rule', id: rule[0], rule: rule[1] } : { source: 'manual' } }]
}
/** The payments with the tags that the family gave them. */
export const tagged = (list: Transaction[]) =>
  list.map((x) => {
    const tags = x.tags ?? tagsOf(x)
    return tags ? { ...x, tags } : x
  })

const november: Row[] = [
  ['11-30', 1, 'Corner Shop', 'Card payment', -44_18, 'Groceries'],
  ['11-29', 7, 'Old Town Bistro', 'Card payment', -38_20],
  ['11-28', 1, 'Little Feet Shoes', 'Card payment', -39_90],
  ['11-28', 4, 'Jānis', 'For the holidays', -150_00],
  ['11-26', 1, 'Corner Shop', 'Card payment', -36_15, 'Groceries'],
  ['11-26', 7, 'Streamly', 'Monthly plan', -11_99, 'Subscriptions'],
  ['11-24', 1, 'Quick Net', 'Internet, November', -19_99, 'Internet'],
  ['11-24', 4, 'Northern Mobile', 'Invoice 4471', -14_50, 'Phone'],
  ['11-23', 4, 'Fuel Stop 24', 'Card payment', -61_74, 'Fuel'],
  ['11-21', 1, 'Cinema Riverside', 'Tickets', -22_00, 'Entertainment', { note: 'Birthday of Mia, with friends' }],
  ['11-20', 4, 'Hillside Dental', 'Invoice 208', -85_00, 'Doctors'],
  ['11-19', 1, 'Corner Shop', 'Card payment', -27_64, 'Groceries'],
  ['11-18', 7, 'Second Page Books', 'Card payment', -16_80],
  ['11-17', 4, 'Fuel Stop 24', 'Card payment', -55_30, 'Fuel'],
  ['11-16', 7, 'Mountain Outdoor International Equipment Store', 'Order 5512-A, delivery to the parcel machine', -74_95],
  ['11-15', 1, 'State Social Agency', 'Child benefit', 25_00, 'Benefits'],
  ['11-14', 1, 'Corner Shop', 'Card payment', -52_31, 'Groceries'],
  ['11-12', 1, 'Corner Shop', 'Card payment', -41_08, 'Groceries'],
  ['11-11', 4, 'Steady Insurance', 'Car policy', -46_00, 'Insurance'],
  ['11-10', 1, 'Parkside Flats', 'Rent, November', -520_00, 'Rent / mortgage', { reference: '2026-11/17' }],
  ['11-10', 4, 'Riverside Works', 'Salary, October', 1390_00, 'Salary'],
  ['11-09', 7, '', 'Cash withdrawal', -50_00, 'Cash withdrawals', { fee: 1_50 }],
  ['11-09', 1, 'Laura', 'For the concert', 35_00],
  ['11-07', 1, 'Green Pharmacy', 'Card payment', -12_99, 'Pharmacy'],
  ['11-06', 7, 'Garden Café', 'Card payment', -14_60, 'Cafes and restaurants'],
  ['11-05', 1, 'City Transport', 'Monthly ticket', -30_00, 'Public transport'],
  ['11-05', 7, 'Bakery on the Square', 'Card payment', -4_60],
  ['11-05', 7, 'Bakery on the Square', 'Card payment', -4_60],
  ['11-04', 1, 'Corner Shop', 'Card payment', -32_75, 'Groceries'],
  ['11-04', 1, 'Sunny Days Kindergarten', 'November', -110_00, 'Children'],
  ['11-03', 1, 'Northwind Ltd', 'Salary, October', 1480_00, 'Salary'],
  ['11-02', 1, 'Harbour Energy', 'Electricity, October', -64_12, 'Utilities'],
  ['11-02', 1, 'Blue Water', 'Water and heating, October', -88_40, 'Utilities'],
]

const october: Row[] = [
  ['10-31', 1, 'Corner Shop', 'Card payment', -18_40, 'Groceries'],
  ['10-27', 4, 'Fuel Stop 24', 'Card payment', -58_02, 'Fuel'],
  ['10-24', 1, 'Quick Net', 'Internet, October', -19_99, 'Internet'],
  ['10-22', 4, 'Good Garage', 'Winter tyres', -412_00, 'Car maintenance'],
  ['10-19', 1, 'Corner Shop', 'Card payment', -63_27, 'Groceries'],
  ['10-17', 7, 'Old Town Bistro', 'Card payment', -24_60],
  ['10-16', 1, 'Wool and Co', 'Card payment', -79_90, 'Clothing'],
  ['10-12', 4, 'Riverside Works', 'Salary, September', 1390_00, 'Salary'],
  ['10-10', 1, 'Parkside Flats', 'Rent, October', -520_00, 'Rent / mortgage'],
  ['10-08', 7, 'Old Town Bistro', 'Birthday dinner', -86_40, 'Entertainment'],
  ['10-05', 1, 'Northwind Ltd', 'Salary, September', 1480_00, 'Salary'],
  ['10-03', 1, 'Old Town Bistro', 'Card payment', -12_30, 'Cafes and restaurants'],
  ['10-02', 1, 'Harbour Energy', 'Electricity, September', -51_88, 'Utilities'],
]

/** Money between the accounts of the family. They are a list of their own, so the ids above never move. */
const moved: Transaction[] = (
  [
    [201, '11-03', 1, 'Anna', 'To savings, car', -100_00, 2, 202],
    [202, '11-03', 2, 'Anna', 'To savings, car', 100_00, 1, 201],
    [203, '11-08', 1, 'Revolut', 'Top-up', -200_00, 7, 204],
    [204, '11-08', 7, 'Anna', 'Top-up by transfer', 200_00, 1, 203],
    [205, '11-12', 1, 'Swedbank Life', 'Policy of Mia', -40_00, 6, 206],
    [206, '11-12', 6, 'Swedbank Life', 'Policy of Mia', 40_00, 1, 205],
    [207, '11-16', 2, 'Anna', 'From savings, car', -400_00, 1, 208],
    [208, '11-16', 1, 'Anna', 'From savings, car', 400_00, 2, 207],
    [209, '11-18', 1, 'Swedbank Life', 'Extra payment', -400_00, 6, 210],
    [210, '11-18', 6, 'Swedbank Life', 'Extra payment', 400_00, 1, 209],
    // The same amount left the account of Jānis a day earlier, and no text says that it is a transfer.
    [211, '11-29', 3, 'Jānis', 'For the holidays', 150_00],
    [212, '10-03', 1, 'Anna', 'To savings, car', -100_00, 2, 213],
    [213, '10-03', 2, 'Anna', 'To savings, car', 100_00, 1, 212],
    [214, '10-12', 1, 'Swedbank Life', 'Policy of Mia', -40_00, 6, 215],
    [215, '10-12', 6, 'Swedbank Life', 'Policy of Mia', 40_00, 1, 214],
    [216, '10-14', 2, 'Anna', 'From savings, car', -300_00, 1, 217],
    [217, '10-14', 1, 'Anna', 'From savings, car', 300_00, 2, 216],
  ] as [number, string, number, string, string, number, number?, number?][]
).map(([id, day, account, who, description, amount, to, other]) => {
  const mirror = account === 6
  return {
    id,
    account,
    date: `2026-${day}`,
    who,
    description,
    amount,
    ...(to && { transfer: { with: to, other }, by: movedBy(amount, description) }),
    ...(amount < 0 && seriesOf(description)),
    ...(mirror ? { mirror, by: undefined } : { file: 'statement-november.csv' }),
  }
})
function movedBy(amount: number, description: string): Transaction['by'] {
  if (amount < 0 && description === 'To savings, car') return { source: 'rule', id: 11, rule: 'To savings, car → Anna Swedbank Savings ·\u00a0car' }
  if (description === 'Policy of Mia') return { source: 'rule', id: 12, rule: 'Policy of Mia → Mia Swedbank Life Investment' }
  return description === 'Extra payment' ? { source: 'manual' } : { source: 'match' }
}

const build = (rows: Row[], first: number) =>
  rows.map(([day, account, who, description, amount, name, more], i): Transaction => {
    const date = `2026-${day}`
    return {
      id: first + i,
      account,
      date,
      who: who || undefined,
      description,
      amount,
      time: account === 7 ? `${date}T09:24:00Z` : undefined,
      file: account === 7 ? 'account-statement_2026-11.csv' : 'statement-november.csv',
      ...(name ? { category: category(name), by: chosenBy(who) } : {}),
      ...seriesOf(who),
      raw: [
        ['Row type', '20'],
        ['Date', date.split('-').reverse().join('.')],
        ['Beneficiary', who],
        ['Details', description],
        ['Amount', (Math.abs(amount) / 100).toFixed(2).replace('.', ',')],
        ['Currency', 'EUR'],
        ['Debit/Credit', amount < 0 ? 'D' : 'K'],
      ],
      ...more,
    }
  })

/** The newest first; on one day transfers and payments of debts come last. */
export const transactions: Transaction[] = tagged([
  ...build(november, 1),
  ...build(october, 101),
  ...moved,
  ...recentDebtPayments,
]).toSorted((a, b) => b.date.localeCompare(a.date))

/** The payment with this id. */
export function payment(id: number) {
  const found = transactions.find((x) => x.id === id)
  if (!found) throw new Error(`no payment ${id}`)
  return found
}

/** Only one salary came: the family spent more than it earned. */
export const overspent = transactions.filter((x) => x.who !== 'Northwind Ltd' && x.who !== 'Riverside Works')

/** Everything has its category. */
export const sorted = transactions.map((x) =>
  x.category || x.transfer || x.debt ? x : { ...x, category: category(x.amount > 0 ? 'Other income' : 'Other') },
)

/** More than one page: 240 payments in one month. */
export const many: Transaction[] = Array.from({ length: 240 }, (_, i) => ({
  ...payment((i % november.length) + 1),
  id: 1000 + i,
  date: `2026-11-${String(30 - Math.floor(i / 8)).padStart(2, '0')}`,
}))
