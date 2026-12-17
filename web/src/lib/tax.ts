// What the page of the tax refund shows (docs/spec.md §6.14, §7.11). The page gets it as props; when the API of M12
// exists, its generated types replace the ones here. The server sorts, counts and knows the limits of each year.

/** What the state gives income tax back for. The first three share one limit, the other two another one. */
export const TAX_KINDS = ['health', 'learning', 'donation', 'pension', 'life'] as const
export type TaxKind = (typeof TAX_KINDS)[number]

/** What the payments of a category are. "ask": only some of them count, so Moneta asks. Missing: none of them. */
export const TAX_RULES = [...TAX_KINDS, 'ask'] as const
export type TaxRule = (typeof TAX_RULES)[number]

/** What one payment counts as, and for whom: a limit belongs to the person it was for, not to the one who paid. */
export type TaxChoice = { kind: TaxKind | 'none'; person?: number }

export type TaxPayment = {
  id: number
  date: string
  who?: string
  description?: string
  account: number
  /** Cents, positive. Negative is money that came back. */
  amount: number
}
export type CountedPayment = TaxPayment & { kind: TaxKind; person: number }

/** The rules of a year. They come with Moneta, not from its code. */
export type TaxLimits = {
  /** The year they are from. An earlier one than that of the report: the new ones are not known yet. */
  year: number
  /** For health, education and donations together, for each person. */
  joint: number
  /** For pension funds and life insurance together. */
  savings: number
  /** What comes back, in hundredths of a percent. */
  rate: number
}

export type TaxPerson = {
  person: number
  payments: CountedPayment[]
  /** What was paid less what came back. */
  sums: Partial<Record<TaxKind, number>>
  /** Was over the limit in one of the three years before, so it counts now. */
  earlier: number
  /** What counts, of each limit. */
  joint: number
  savings: number
  /** Over the limit now: it counts in the next three years. Not for donations, pension funds and life insurance. */
  next: number
}

/** Payments to one payee that Moneta cannot sort by itself. */
export type TaxQuestion = {
  id: string
  who: string
  payments: TaxPayment[]
  /** Known already; then only the person is missing. */
  kind?: TaxKind
}

/** running: from 1 March after it, the declaration can be handed in. open: now. late: more than three years ago. */
export type TaxStage = 'running' | 'open' | 'late'

/** A year in the list of reports. */
export type TaxYear = { year: number; stage: TaxStage; back: number; questions: number }

export type TaxReport = {
  year: number
  /** All years that have something, in any order. */
  years: number[]
  stage: TaxStage
  limits: TaxLimits
  people: TaxPerson[]
  /** What could come back, for everybody together. */
  back: number
  questions: TaxQuestion[]
  /** The address of the same as a file. */
  file: string
}

const COLORS: Record<TaxKind, number> = { health: 7, learning: 1, donation: 8, pension: 3, life: 4 }
export const taxColor = (kind: TaxKind) => `var(--series-${COLORS[kind]})`

type BarPart = { color: string; amount: number }

/** What fills the shared limit, in the order of the tax office: donations first, then what is left from earlier years. */
export const jointParts = ({ sums, earlier }: Pick<TaxPerson, 'sums' | 'earlier'>): BarPart[] => [
  { color: taxColor('donation'), amount: sums.donation ?? 0 },
  { color: 'var(--muted-foreground)', amount: earlier },
  { color: taxColor('health'), amount: sums.health ?? 0 },
  { color: taxColor('learning'), amount: sums.learning ?? 0 },
]
export const savingsParts = ({ sums }: Pick<TaxPerson, 'sums'>): BarPart[] => [
  { color: taxColor('pension'), amount: sums.pension ?? 0 },
  { color: taxColor('life'), amount: sums.life ?? 0 },
]

/** The parts that fit into the limit, one after the other. What is over it is cut off. */
export function fill(parts: BarPart[], limit: number): BarPart[] {
  let left = limit
  return parts.flatMap(({ color, amount }) => {
    const fits = Math.min(Math.max(0, amount), left)
    left -= fits
    return fits > 0 ? [{ color, amount: fits }] : []
  })
}

export const isTaxKind = (value: unknown): value is TaxKind => TAX_KINDS.includes(value as TaxKind)
