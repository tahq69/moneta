import { type Category, categoryTree, matchesCategory, moveCategory, viewCategories } from '@/lib/categories'

const category = (id: number, names: Category['names'], more: Partial<Category> = {}): Category => ({
  id,
  names,
  kind: 'spending',
  icon: 'shapes',
  color: 1,
  payments: 0,
  rules: 0,
  ...more,
})

const categories = [
  category(1, { en: 'Transport', lv: 'Transports', ru: 'Транспорт' }, { color: 5 }),
  category(2, { en: 'Groceries', lv: 'Pārtika', ru: 'Продукты' }),
  category(3, { en: 'Fuel', lv: 'Degviela', ru: 'Топливо' }, { parent: 1, color: 2 }),
  category(4, { lv: 'Makšķerēšana' }),
  category(5, { en: 'Salary' }, { kind: 'income' }),
]

describe('viewCategories', () => {
  it('names the category it is in and takes its colour', () => {
    const fuel = viewCategories(categories, 'lv').get(3)!
    expect(fuel).toMatchObject({ name: 'Degviela', path: 'Transports › Degviela', color: 'var(--series-5)' })
  })

  it('shows the name there is when the language has none', () => {
    expect(viewCategories(categories, 'ru').get(4)!.name).toBe('Makšķerēšana')
  })
})

describe('matchesCategory', () => {
  const found = (query: string) =>
    [...viewCategories(categories, 'en').values()].filter((c) => matchesCategory(c, query)).map((c) => c.id)

  it.each([
    ['groc', [2]],
    ['partika', [2]], // without accents, in another language
    ['ПРОДУКТЫ', [2]],
    ['transport', [1, 3]], // and everything inside it
    ['fuel trans', [3]],
    ['', [1, 2, 3, 4, 5]],
    ['xyz', []],
  ])('%s', (query, ids) => expect(found(query)).toEqual(ids))
})

it('moves a category among those beside it only', () => {
  const ids = (moved: number, to: number) => moveCategory(categories, categories[moved - 1], to).map((c) => c.id)
  expect(ids(4, 0)).toEqual([4, 1, 3, 2, 5]) // the main spending ones share their places
  expect(ids(1, 2)).toEqual([2, 4, 3, 1, 5])
  expect(ids(3, 1)).toEqual([1, 2, 3, 4, 5]) // alone inside Transport
})

it('lists every category after the one it is in', () => {
  expect(categoryTree(categories, 'spending').map((c) => c.id)).toEqual([1, 3, 2, 4])
  expect(categoryTree(categories, 'income').map((c) => c.id)).toEqual([5])
})
