import {
  BackpackIcon,
  CarIcon,
  CircleQuestionMarkIcon,
  ClapperboardIcon,
  HeartPulseIcon,
  HouseIcon,
  LandmarkIcon,
  type LucideIcon,
  PiggyBankIcon,
  ShoppingBasketIcon,
  WalletIcon,
} from 'lucide-react'

/** The colour belongs to the category, not to its place in the list (see series.css). */
const LOOK: Record<string, { Icon: LucideIcon; color: string }> = {
  Home: { Icon: HouseIcon, color: 'var(--c1)' },
  Loans: { Icon: LandmarkIcon, color: 'var(--c2)' },
  Groceries: { Icon: ShoppingBasketIcon, color: 'var(--c3)' },
  Savings: { Icon: PiggyBankIcon, color: 'var(--c4)' },
  Transport: { Icon: CarIcon, color: 'var(--c5)' },
  Children: { Icon: BackpackIcon, color: 'var(--c6)' },
  Health: { Icon: HeartPulseIcon, color: 'var(--c7)' },
  'Going out': { Icon: ClapperboardIcon, color: 'var(--c8)' },
  Income: { Icon: WalletIcon, color: 'var(--c-in)' },
}

export const CATEGORY_NAMES = Object.keys(LOOK).filter((name) => name !== 'Income')

export const lookOf = (category: string | null) =>
  LOOK[category ?? ''] ?? { Icon: CircleQuestionMarkIcon, color: 'var(--c-none)' }
