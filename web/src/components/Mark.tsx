import {
  ArrowLeftRightIcon,
  BanknoteIcon,
  CarIcon,
  CircleQuestionMarkIcon,
  CreditCardIcon,
  GraduationCapIcon,
  HandCoinsIcon,
  HandHeartIcon,
  HandshakeIcon,
  HeartPulseIcon,
  HouseIcon,
  LandmarkIcon,
  type LucideIcon,
  PiggyBankIcon,
  ReceiptTextIcon,
  RepeatIcon,
  TagIcon,
  TrendingUpIcon,
  UmbrellaIcon,
  UsersIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'

import { type AccountType, type Person, personColor } from '@/lib/accounts'
import type { CategoryView } from '@/lib/categories'
import { CATEGORY_ICONS, type CategoryIconName } from '@/lib/categoryIcons'
import { type Debt, debtColor, type DebtKind } from '@/lib/debts'
import type { SeriesKind } from '@/lib/recurring'
import { kindOf, type Result } from '@/lib/rules'
import { type Tag, tagColor } from '@/lib/tags'
import { taxColor, type TaxKind } from '@/lib/tax'

/** The round picture at the start of a line. It repeats what the line says, so screen readers skip it. */
export function Mark({ color, children }: { color?: string; children: ReactNode }) {
  return (
    <span
      aria-hidden
      data-slot="mark"
      className="grid size-10 shrink-0 place-items-center rounded-full bg-secondary font-medium [&_svg]:size-5"
      style={color ? { background: `color-mix(in srgb, ${color} 30%, transparent)` } : undefined}
    >
      {children}
    </span>
  )
}

/** The first letter in the person's colour; "shared" gets people without a colour. */
export function PersonMark({ person }: { person: Pick<Person, 'id' | 'name'> | 'shared' }) {
  if (person === 'shared') {
    return (
      <Mark>
        <UsersIcon strokeWidth={1.5} />
      </Mark>
    )
  }
  return <Mark color={personColor(person.id)}>{[...person.name.trim()][0]?.toUpperCase()}</Mark>
}

const ICONS: Record<AccountType, LucideIcon> = {
  checking: LandmarkIcon,
  card: CreditCardIcon,
  savings: PiggyBankIcon,
  investment: TrendingUpIcon,
  cash: BanknoteIcon,
  loan: HandCoinsIcon,
}

export function AccountIcon({ type }: { type: AccountType }) {
  const Icon = ICONS[type]
  return <Icon aria-hidden strokeWidth={1.5} />
}

/** The picture of a category in its colour; a question mark while a payment has none. */
export function CategoryMark({ category }: { category?: Pick<CategoryView, 'icon' | 'color'> }) {
  const Icon = category ? CATEGORY_ICONS[category.icon] : CircleQuestionMarkIcon
  return (
    <Mark color={category?.color}>
      <Icon strokeWidth={1.5} />
    </Mark>
  )
}

const DEBTS: Record<DebtKind, LucideIcon> = {
  loan: HandCoinsIcon,
  mortgage: HouseIcon,
  card: CreditCardIcon,
  leasing: CarIcon,
  personal: HandshakeIcon,
  other: ReceiptTextIcon,
}

export function DebtIcon({ kind }: { kind: DebtKind }) {
  const Icon = DEBTS[kind]
  return <Icon aria-hidden strokeWidth={1.5} />
}

/** A debt in its colour. Without one: any debt, found by the number of its contract. */
export function DebtMark({ debt }: { debt?: Pick<Debt, 'id' | 'kind'> }) {
  return (
    <Mark color={debt && debtColor(debt.id)}>
      <DebtIcon kind={debt?.kind ?? 'loan'} />
    </Mark>
  )
}

/** A tag in its colour. */
export function TagMark({ tag }: { tag?: Pick<Tag, 'color'> }) {
  return (
    <Mark color={tag && tagColor(tag)}>
      <TagIcon strokeWidth={1.5} />
    </Mark>
  )
}

const TAXES: Record<TaxKind, LucideIcon> = {
  health: HeartPulseIcon,
  learning: GraduationCapIcon,
  donation: HandHeartIcon,
  pension: PiggyBankIcon,
  life: UmbrellaIcon,
}

export function TaxIcon({ kind }: { kind: TaxKind }) {
  const Icon = TAXES[kind]
  return <Icon aria-hidden strokeWidth={1.5} />
}

/** Something the state gives tax back for. */
export function TaxMark({ kind }: { kind: TaxKind }) {
  return (
    <Mark color={taxColor(kind)}>
      <TaxIcon kind={kind} />
    </Mark>
  )
}

type ResultProps = { result: Result; category?: Pick<CategoryView, 'icon' | 'color'>; debts: Debt[]; tags?: Tag[] }

/** What a rule gives its payments. */
export function ResultMark({ result, category, debts, tags }: ResultProps) {
  const { transfer, debt, series } = result
  if (kindOf(result) === 'tags') return <TagMark tag={tags?.find((tag) => tag.id === result.tags![0])} />
  if (series !== undefined) return <SeriesMark />
  if (debt) return <DebtMark debt={debts.find((d) => d.id === debt.to)} />
  return transfer === undefined ? <CategoryMark category={category} /> : <TransferMark />
}

/** Money that only moved between own accounts. It has no colour: it is not a part of the spending. */
export function TransferMark() {
  return (
    <Mark>
      <ArrowLeftRightIcon strokeWidth={1.5} />
    </Mark>
  )
}

/** A recurring payment has the picture of its category, if it has one. */
export function SeriesMark({ kind, category }: { kind?: SeriesKind; category?: Pick<CategoryView, 'icon' | 'color'> }) {
  if (kind === 'move') return <TransferMark />
  if (category) return <CategoryMark category={category} />
  return (
    <Mark>
      <RepeatIcon strokeWidth={1.5} />
    </Mark>
  )
}

export function CategoryIcon({ icon }: { icon: CategoryIconName }) {
  const Icon = CATEGORY_ICONS[icon]
  return <Icon aria-hidden strokeWidth={1.5} />
}
