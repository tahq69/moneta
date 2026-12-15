import { type Account, type AccountFields, accountName, personColor, shortAccountName, totals } from './accounts'
import i18n from './i18n'

const people = [
  { id: 1, name: 'Anna' },
  { id: 2, name: 'Mia' },
]
const fields: AccountFields = { owner: 1, bank: 'Swedbank', type: 'checking', label: '', openingBalance: 0 }
const account = (change: Partial<Account>): Account => ({
  ...fields,
  id: 1,
  balance: 0,
  archived: false,
  hasPayments: false,
  ...change,
})

describe('accountName', () => {
  it.each([
    [{}, 'Anna Swedbank Checking'],
    [{ owner: 'shared', bank: 'Revolut', type: 'card' }, 'Shared Revolut Card'],
    [{ owner: 2, bank: 'Swedbank Life', type: 'investment' }, 'Mia Swedbank Life Investment'],
    [{ bank: '', type: 'cash' }, 'Anna Cash'],
    [{ type: 'savings', label: ' car ' }, 'Anna Swedbank Savings ·\u00a0car'],
  ] as [Partial<AccountFields>, string][])('puts owner, bank and type together: %o', (change, name) => {
    expect(accountName({ ...fields, ...change }, people, i18n.t)).toBe(name)
  })

  it('bends "shared" to the type', () => {
    const shared = (language: string, type: AccountFields['type']) =>
      accountName({ ...fields, owner: 'shared', type }, people, i18n.getFixedT(language))
    expect(shared('lv', 'checking')).toBe('Kopīgs Swedbank Norēķinu konts')
    expect(shared('lv', 'card')).toBe('Kopīga Swedbank Karte')
    expect(shared('ru', 'checking')).toBe('Общий Swedbank Расчётный')
    expect(shared('ru', 'card')).toBe('Общая Swedbank Карта')
  })

  it('can leave out the owner', () => {
    expect(shortAccountName({ ...fields, label: '1234' }, i18n.t)).toBe('Swedbank Checking ·\u00a01234')
  })
})

describe('totals', () => {
  it('adds up each group and leaves out archived accounts', () => {
    expect(
      totals([
        account({ balance: 100_00 }),
        account({ type: 'card', balance: -25_50 }),
        account({ type: 'cash', balance: 10_00 }),
        account({ type: 'savings', balance: 500_00 }),
        account({ type: 'investment', balance: 1 }),
        account({ type: 'loan', balance: -900_00 }),
        account({ balance: 77_00, archived: true }),
      ]),
    ).toEqual({ everyday: 84_50, savings: 500_01, debt: -900_00 })
  })
})

describe('personColor', () => {
  it('starts again after the eighth person', () => {
    expect([1, 8, 9].map(personColor)).toEqual(['var(--series-1)', 'var(--series-8)', 'var(--series-1)'])
  })
})
