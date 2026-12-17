import type { TFunction } from 'i18next'

// What the pages of people and accounts show (docs/spec.md §3, §4). The pages get these as props;
// when the API of M1 exists, its generated types replace the ones here.

export const ACCOUNT_TYPES = ['checking', 'card', 'savings', 'investment', 'cash', 'loan'] as const
export type AccountType = (typeof ACCOUNT_TYPES)[number]

/** Names of banks are the same in every language. Any other name can be typed in. */
export const BANKS = ['Swedbank', 'Revolut', 'SEB', 'Luminor', 'Citadele', 'Swedbank Life']

export type Person = {
  id: number
  name: string
  /** Has or had a login. */
  username?: string
  /** The login works. */
  active?: boolean
  /** The person who is logged in. */
  you?: boolean
  /** How many accounts they own, archived ones included. */
  accounts?: number
}

export type PersonFields = {
  name: string
  login: boolean
  username: string
  /** Empty: the password stays as it is. */
  password: string
}

export type AccountFields = {
  owner: number | 'shared'
  /** Empty for cash. */
  bank: string
  type: AccountType
  label: string
  /** Cents; negative when money is owed. */
  openingBalance: number
  /** What is paid in here may give some income tax back. Only for investments. */
  tax?: 'pension' | 'life'
  /** The day of the opening balance: "2026-03-05". Only for cash, where no statement says it. */
  since?: string
}

export type Account = AccountFields & {
  id: number
  balance: number
  archived: boolean
  hasPayments: boolean
  /** True: no statement of it was ever imported. Moneta adds the other side of transfers there itself. */
  noStatements?: boolean
  /** What stands for this account in statements, learned from imports and transfers. */
  knownAs?: KnownName[]
  /** When people last counted the cash, and what Moneta did not know of: negative is money that was missing. */
  counted?: { date: string; difference: number }
}

export type KnownName = { id: number; text: string; from: 'statement' | 'transfer' }

export type AccountGroup = 'everyday' | 'savings' | 'debt'

const GROUPS: Record<AccountType, AccountGroup> = {
  checking: 'everyday',
  card: 'everyday',
  cash: 'everyday',
  savings: 'savings',
  investment: 'savings',
  loan: 'debt',
}

/** "Anna Swedbank Checking · car". The only place that builds names of accounts. */
export function accountName(account: Omit<AccountFields, 'openingBalance'>, people: Person[], t: TFunction): string {
  // The word "shared" changes with the type in Latvian and Russian.
  const owner =
    account.owner === 'shared'
      ? t(`accounts.sharedWith.${account.type}`)
      : people.find((p) => p.id === account.owner)?.name
  return [owner, shortAccountName(account, t)].filter(Boolean).join(' ')
}

/** "Swedbank Checking · car", for lists that already say whose account it is. */
export function shortAccountName({ bank, type, label }: Omit<AccountFields, 'openingBalance' | 'owner'>, t: TFunction) {
  const name = [bank.trim(), t(`accounts.types.${type}`)].filter(Boolean).join(' ')
  return label.trim() ? `${name} ·\u00a0${label.trim()}` : name // the dot stays with the label
}

/** The sum of the balances per group, without archived accounts. */
export function totals(accounts: Account[]): Record<AccountGroup, number> {
  const sums = { everyday: 0, savings: 0, debt: 0 }
  for (const account of accounts) {
    if (!account.archived) sums[GROUPS[account.type]] += account.balance
  }
  return sums
}

export const groupOf = (type: AccountType) => GROUPS[type]

/** The colour of a person. It belongs to the person, so it never changes with the order of a list. */
export const personColor = (id: number) => `var(--series-${((id - 1) % 8) + 1})`
