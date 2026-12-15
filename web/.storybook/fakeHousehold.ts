import type { Account, AccountFields, Person, PersonFields } from '@/lib/accounts'

// An invented family for the pages whose API does not exist yet.

export const people: Person[] = [
  { id: 1, name: 'Anna', username: 'anna', active: true, you: true },
  { id: 2, name: 'Jānis', username: 'janis', active: true },
  { id: 3, name: 'Mia' },
]

const account = (
  id: number,
  owner: Account['owner'],
  bank: string,
  type: Account['type'],
  balance: number,
  more: Partial<Account> = {},
): Account => ({
  id,
  owner,
  bank,
  type,
  label: '',
  openingBalance: 0,
  balance,
  archived: false,
  hasPayments: true,
  ...more,
})

export const accounts: Account[] = [
  account(1, 1, 'Swedbank', 'checking', 1240_55, { openingBalance: 310_00 }),
  account(2, 1, 'Swedbank', 'savings', 2600_00, { label: 'car' }),
  account(3, 1, 'Swedbank', 'savings', 450_00, { label: 'holidays' }),
  account(4, 2, 'SEB', 'checking', -35_20),
  account(5, 2, '', 'cash', 80_00, { hasPayments: false }),
  account(6, 3, 'Swedbank Life', 'investment', 1875_40),
  account(7, 'shared', 'Revolut', 'card', 318_90),
  account(8, 'shared', 'Luminor', 'loan', -6200_00, { openingBalance: -9000_00 }),
  account(9, 2, 'Citadele', 'checking', 0, { archived: true }),
]

const soon = () => new Promise((resolve) => setTimeout(resolve, 300))

/** The actions of the pages, on lists that live as long as the story. */
export function fakeActions(
  setAccounts: (change: (old: Account[]) => Account[]) => void,
  setPeople: (change: (old: Person[]) => Person[]) => void,
) {
  return {
    async saveAccount(fields: AccountFields, old?: Account) {
      await soon()
      const saved = old
        ? { ...old, ...fields, balance: old.balance + fields.openingBalance - old.openingBalance }
        : account(Date.now(), fields.owner, fields.bank, fields.type, fields.openingBalance, { ...fields, hasPayments: false })
      setAccounts((list) => (old ? list.map((a) => (a.id === old.id ? saved : a)) : [...list, saved]))
      return saved
    },
    async archiveAccount({ id }: Account, archived: boolean) {
      await soon()
      setAccounts((list) => list.map((a) => (a.id === id ? { ...a, archived } : a)))
    },
    async deleteAccount({ id }: Account) {
      await soon()
      setAccounts((list) => list.filter((a) => a.id !== id))
    },
    async savePerson({ name, login, username }: PersonFields, old?: Person) {
      await soon()
      const change = { name, active: login, username: login ? username : old?.username }
      setPeople((list) =>
        old
          ? list.map((p) => (p.id === old.id ? { ...p, ...change } : p))
          : [...list, { id: Math.max(...list.map((p) => p.id)) + 1, ...change }],
      )
    },
    async removePerson({ id }: Person) {
      await soon()
      setPeople((list) => list.filter((p) => p.id !== id))
    },
  }
}
