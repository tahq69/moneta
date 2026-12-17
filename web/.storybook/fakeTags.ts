import type { Tag, TagLink } from '@/lib/tags'
import type { Transaction } from '@/lib/transactions'

import { olderDebtPayments } from './fakeDebts'
import { olderPayments } from './fakeSeries'
import { category, tagged } from './fakeTransactions'

// Invented tags of the family in fakeHousehold.ts, and older payments that have them. useFakeTags counts and adds up.

const tag = (id: number, name: string, color: number, archived?: boolean): Tag => ({ id, name, color, archived, payments: 0, rules: 0 })

export const tags: Tag[] = [
  tag(1, 'Vacation 2026', 5),
  tag(2, 'Car', 2),
  tag(3, 'Mia', 6),
  tag(4, 'Christmas', 8),
  tag(5, 'Kitchen renovation', 1, true),
  tag(6, 'Garden', 3),
]

type Row = [date: string, account: number, who: string, what: string, cents: number, category?: string]

const byTag: Record<number, Row[]> = {
  1: [
    ['2026-05-20', 1, 'Blue Sky Air', 'Flights for three, July', -412_60, 'Entertainment'],
    ['2026-06-18', 7, 'Mountain Outdoor International Equipment Store', 'Backpack and sandals', -96_40, 'Clothing'],
    ['2026-06-24', 4, 'Steady Insurance', 'Travel policy', -38_50, 'Insurance'],
    ['2026-07-03', 4, 'Airport Parking', 'Two weeks', -54_00, 'Parking'],
    ['2026-07-04', 7, 'Villa Olive', 'Apartment, 12 nights', -864_00, 'Entertainment'],
    ['2026-07-05', 7, 'Mercado Sol', 'Card payment', -61_18, 'Groceries'],
    ['2026-07-06', 7, 'Taverna Marina', 'Card payment', -47_30, 'Cafes and restaurants'],
    ['2026-07-07', 7, 'Costa Rent a Car', 'Four days', -148_00, 'Transport'],
    ['2026-07-08', 7, 'Playa Fuel', 'Card payment', -36_20, 'Fuel'],
    ['2026-07-09', 7, 'Aquapark Azul', 'Tickets', -72_00, 'Entertainment'],
    ['2026-07-10', 7, '', 'Cash withdrawal', -100_00, 'Cash withdrawals'],
    ['2026-07-11', 7, 'Mercado Sol', 'Card payment', -38_95, 'Groceries'],
    ['2026-07-12', 7, 'Taverna Marina', 'Card payment', -52_80, 'Cafes and restaurants'],
    ['2026-07-13', 7, 'Farmacia Centro', 'Card payment', -14_25, 'Pharmacy'],
    ['2026-07-14', 7, 'Pink Flamingo', 'Card payment', -23_00],
    ['2026-08-06', 7, 'Villa Olive', 'Deposit returned', 100_00, 'Refunds'],
  ],
  2: [
    ['2025-10-21', 4, 'Good Garage', 'Winter tyres, oil', -186_00, 'Car maintenance'],
    ['2025-12-09', 4, 'Fuel Stop 24', 'Card payment', -52_10, 'Fuel'],
    ['2026-01-14', 4, 'Fuel Stop 24', 'Card payment', -58_75, 'Fuel'],
    ['2026-02-11', 4, 'Fuel Stop 24', 'Card payment', -49_30, 'Fuel'],
    ['2026-03-12', 4, 'Road Safety Office', 'Yearly inspection', -48_20, 'Taxes and fees'],
    ['2026-03-18', 4, 'Fuel Stop 24', 'Card payment', -55_05, 'Fuel'],
    ['2026-04-15', 4, 'Good Garage', 'Summer tyres, brakes', -264_00, 'Car maintenance'],
    ['2026-04-20', 4, 'Edgars', 'For the old tyres', 80_00, 'Other income'],
    ['2026-05-13', 4, 'Fuel Stop 24', 'Card payment', -61_90, 'Fuel'],
    ['2026-06-10', 4, 'Fuel Stop 24', 'Card payment', -64_15, 'Fuel'],
    ['2026-08-19', 4, 'Fuel Stop 24', 'Card payment', -57_60, 'Fuel'],
    ['2026-09-16', 4, 'City Parking', 'September', -18_00, 'Parking'],
  ],
  3: [
    ['2026-03-07', 1, 'Little Feet Shoes', 'Card payment', -44_90, 'Clothing'],
    ['2026-08-27', 1, 'Second Page Books', 'For kindergarten', -31_20, 'Children'],
  ],
  4: [
    ['2025-12-06', 1, 'Toy Corner', 'Card payment', -68_40, 'Gifts'],
    ['2025-12-13', 7, 'Second Page Books', 'Card payment', -42_15, 'Gifts'],
    ['2025-12-20', 1, 'Forest Farm', 'Tree', -25_00, 'Home and household'],
    ['2025-12-22', 1, 'Corner Shop', 'Card payment', -118_62, 'Groceries'],
    ['2025-12-29', 1, 'Toy Corner', 'Exchange', 12_00, 'Refunds'],
  ],
  5: [
    ['2025-03-11', 1, 'Oak and Pine Kitchens', 'First part', -1200_00, 'Repairs'],
    ['2025-04-08', 4, 'White Line Appliances', 'Oven and hob', -689_00, 'Home and household'],
    ['2025-04-22', 1, 'Oak and Pine Kitchens', 'Second part', -1350_00, 'Repairs'],
    ['2025-05-06', 1, 'Paint and Brush', 'Card payment', -74_30, 'Repairs'],
  ],
}

const RULE: TagLink['by'] = { source: 'rule', id: 2, rule: 'Fuel Stop → Fuel' }
let next = 7001
const rows = Object.entries(byTag).flatMap(([id, list]) =>
  list.map(
    ([date, account, who, description, amount, name]): Transaction => ({
      id: next++,
      account,
      date,
      who: who || undefined,
      description,
      amount,
      file: 'statement-older.csv',
      ...(name && { category: category(name), by: { source: 'manual' } }),
      tags: [{ id: Number(id), by: who === 'Fuel Stop 24' ? RULE : { source: 'manual' } }],
    }),
  ),
)

/** Money for the trip that only moved: it has the tag, but it is not counted. */
const moved: Transaction = {
  id: next++,
  account: 1,
  date: '2026-07-01',
  who: 'Revolut',
  description: 'For the trip',
  amount: -900_00,
  file: 'statement-older.csv',
  transfer: { with: 7 },
  by: { source: 'manual' },
  tags: [{ id: 1, by: { source: 'manual' } }],
}

/** Only reports, and the list of payments with a tag in its filters, look this far back. */
export const taggedPayments: Transaction[] = [
  ...rows,
  moved,
  ...tagged(olderDebtPayments.filter((x) => x.who === 'Harbour Leasing')),
]
export const olderTagged = tagged(olderPayments)
