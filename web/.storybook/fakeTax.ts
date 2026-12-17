import type { TaxChoice, TaxLimits } from '@/lib/tax'
import type { Transaction } from '@/lib/transactions'

import { category } from './fakeTransactions'

// Invented payments of the family in fakeHousehold.ts that the state gives tax back for. useFakeTax adds them up.

type Row = [date: string, account: number, who: string, what: string, cents: number, category: string, tax?: TaxChoice]

const anna = 1
const janis = 2
const mia = 3

const rows: Row[] = [
  ['2025-02-17', 1, 'Hillside Dental', 'Invoice 88', -900_00, 'Doctors'],
  ['2025-04-09', 4, 'Riverside College', 'Evening course, spring', -420_00, 'Other', { kind: 'learning', person: janis }],
  ['2025-09-15', 7, 'Little Oak Clinic', 'Check-up', -65_00, 'Doctors', { kind: 'health', person: mia }],
  ['2025-11-21', 1, 'Warm Paws Shelter', 'Donation', -40_00, 'Gifts', { kind: 'donation', person: anna }],
  ['2026-01-20', 1, 'Good Health Insurance', 'Health policy', -180_00, 'Insurance', { kind: 'health', person: anna }],
  ['2026-02-12', 1, 'Clear View Clinic', 'Blood tests', -42_00, 'Doctors'],
  ['2026-03-05', 1, 'Hillside Dental', 'Invoice 122', -130_00, 'Doctors'],
  ['2026-03-20', 1, 'Hillside Dental', 'Invoice 122, corrected', 30_00, 'Doctors'],
  ['2026-04-18', 1, 'Warm Paws Shelter', 'Donation', -50_00, 'Gifts', { kind: 'donation', person: anna }],
  ['2026-05-14', 4, 'Hillside Dental', 'Invoice 140', -240_00, 'Doctors'],
  ['2026-06-02', 7, 'Hillside Dental', 'Invoice 171', -95_00, 'Doctors'],
  ['2026-08-12', 7, 'Little Oak Clinic', 'Vaccination', -60_00, 'Doctors'],
  ['2026-09-02', 4, 'Riverside College', 'Evening course, autumn', -480_00, 'Other', { kind: 'learning', person: janis }],
  ['2026-09-28', 7, 'Little Oak Clinic', 'Check-up', -45_00, 'Doctors'],
]

/** Only the report looks this far back, and the list of payments when a month from then is opened. */
export const taxPayments: Transaction[] = rows.map(([date, account, who, description, amount, name], i) => ({
  id: 8001 + i,
  account,
  date,
  who,
  description,
  amount,
  category: category(name),
  by: { source: 'manual' },
  file: 'statement-older.csv',
}))

/** What the family said about single payments, and about everything from a payee or to a savings account. */
export const taxChoices: Record<number, TaxChoice> = Object.fromEntries(
  rows.flatMap(([, , , , , , tax], i) => (tax ? [[8001 + i, tax]] : [])),
)
export const taxByPayee: Record<string, TaxChoice> = {
  'Sunny Days Kindergarten': { kind: 'none' },
  'Music School No 3': { kind: 'learning', person: mia },
  'Dolphin Pool': { kind: 'learning', person: mia },
  // Her policy, but Anna pays for it and declares it.
  'Swedbank Life': { kind: 'life', person: anna },
}

/** Those of 2025, from the guide of the tax office. The real ones come with M12 and are checked every year. */
export const taxLimits = (year: number): TaxLimits => ({ year, joint: 600_00, savings: 4000_00, rate: 25_50 })
