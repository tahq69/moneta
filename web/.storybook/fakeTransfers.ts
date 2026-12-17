import type { DebtLink, PairCheck, Transaction, TransferTarget } from '@/lib/transactions'

import { accounts } from './fakeHousehold'

// What the server does with transfers (docs/spec.md §7.2, §7.3), on a list of invented payments.

const DAYS = 4
const dayOf = (x: Transaction) => Date.parse(x.date) / 864e5

/** Nothing is ever imported there, so nobody waits for the other side. */
const isSilent = (target: TransferTarget) => accounts.some((a) => a.id === target && a.noStatements)

/** Payments in other accounts that can be the other side, the nearest day first. */
export function otherSides(list: Transaction[], payment: Transaction, target?: TransferTarget) {
  const far = (x: Transaction) => Math.abs(dayOf(x) - dayOf(payment))
  return list
    .filter(
      (x) =>
        x.account !== payment.account &&
        (target === undefined || x.account === target) &&
        x.amount === -payment.amount &&
        far(x) <= DAYS &&
        !x.mirror &&
        !x.debt &&
        !x.transfer?.other &&
        (!x.transfer || x.transfer.with === payment.account),
    )
    .sort((a, b) => far(a) - far(b))
}

/** Both sides are payments like any other again, and a side that Moneta added is gone. The same for a debt. */
export function unlink(list: Transaction[], id: number): Transaction[] {
  const other = list.find((x) => x.id === id)?.transfer?.other
  return list
    .filter((x) => !(x.id === other && x.mirror))
    .map((x) => (x.id === id || x.id === other ? { ...x, transfer: undefined, debt: undefined, by: undefined } : x))
}

/**
 * Makes a payment a transfer, or a payment of a debt; without a target it is a payment like any other.
 * @param other the payment on the other side, when people chose one.
 * @param silent the account on the other side has no statements.
 */
export function link(list: Transaction[], id: number, to?: TransferTarget | DebtLink, by?: Transaction['by'], other?: number, silent = to !== undefined && typeof to !== 'object' && isSilent(to)) {
  const free = unlink(list, id)
  if (to === undefined) return free
  if (typeof to === 'object') return free.map((x) => (x.id === id ? { ...x, category: undefined, debt: to, by } : x))
  const payment = free.find((x) => x.id === id)!
  const found = otherSides(free, payment, to)
  const side = other ?? (found.length === 1 ? found[0].id : undefined)
  const added = side === undefined && silent ? Math.max(...free.map((x) => x.id)) + 1 : undefined
  return free.flatMap((x): Transaction[] => {
    if (x.id === side) {
      return [{ ...x, category: undefined, transfer: { with: payment.account, other: id }, by: { source: 'match' } }]
    }
    if (x.id !== id) return [x]
    const { date, who, description, amount } = x
    const mirror: Transaction[] = added
      ? [{ id: added, account: Number(to), date, who, description, amount: -amount, mirror: true, transfer: { with: x.account, other: id } }]
      : []
    return [{ ...x, category: undefined, transfer: { with: to, other: side ?? added }, by }, ...mirror]
  })
}

/** What a rule about transfers will find on the other side of a payment. */
export function sideFor(list: Transaction[], payment: Transaction, to: TransferTarget) {
  if (to === 'outside') return undefined
  const other = payment.transfer?.with === to ? list.find((x) => x.id === payment.transfer!.other) : undefined
  if (other) return other.mirror ? 'added' : other
  const found = otherSides(list, payment, to)
  return found.length === 1 ? found[0] : isSilent(to) ? 'added' : 'waiting'
}

/** Payments that nobody sorted and that may be a transfer. */
export const checksOf = (list: Transaction[], answered: number[]): PairCheck[] =>
  list
    .filter((x) => x.amount < 0 && !x.transfer && !x.debt && x.category === undefined && !answered.includes(x.id))
    .map((payment) => ({ id: payment.id, payment, candidates: otherSides(list, payment) }))
    .filter(({ candidates }) => candidates.length > 0)
