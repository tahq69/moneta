import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import type { CategoryIconName } from '@/lib/categoryIcons'
import { type Language, LANGUAGES } from '@/lib/i18n'
import { moveItem } from '@/lib/rules'
import type { TaxRule } from '@/lib/tax'

// What the pages of categories show (docs/spec.md §6.4, §6.5, §10.4). The pages get these as props;
// when the API of M3 exists, its generated types replace the ones here.

export type CategoryKind = 'spending' | 'income'
export type Names = Partial<Record<Language, string>>

export type CategoryFields = {
  /** At least one. Where a language is missing, people see one of the others. */
  names: Names
  kind: CategoryKind
  /** The category it is in. There are only two levels. */
  parent?: number
  icon: CategoryIconName
  /** 1–8, a colour of the palette. One inside another has the colour of that one. */
  color: number
  /** What its payments are for the tax refund. Missing: they do not count. */
  tax?: TaxRule
}

/** `payments` and `rules` count what uses this category itself, without the ones inside it. */
export type Category = CategoryFields & { id: number; payments: number; rules: number }

/** A category as people see it in one language. */
export type CategoryView = {
  id: number
  kind: CategoryKind
  parent?: number
  icon: CategoryIconName
  name: string
  /** "Transport › Fuel" */
  path: string
  /** A variable of the palette. */
  color: string
  /** Names in every language, to search in. */
  words: string
}

/** The language in which the name is shown: that of the page, or the first one that has a name. */
export const nameLanguage = (names: Names, language: string): Language =>
  [language as Language, ...LANGUAGES].find((l) => names[l]) ?? 'en'

export const categoryName = ({ names }: Pick<Category, 'names'>, language: string) =>
  names[nameLanguage(names, language)] ?? ''

/** Small letters without accents: people type "partika" for "Pārtika". */
export const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()

export function viewCategories(categories: Category[], language: string): Map<number, CategoryView> {
  const byId = new Map(categories.map((c) => [c.id, c]))
  return new Map(
    categories.map((category) => {
      const parent = category.parent === undefined ? undefined : byId.get(category.parent)
      const name = categoryName(category, language)
      const view: CategoryView = {
        id: category.id,
        kind: category.kind,
        parent: category.parent,
        icon: category.icon,
        name,
        path: parent ? `${categoryName(parent, language)} › ${name}` : name,
        color: `var(--series-${(parent ?? category).color})`,
        words: plain([parent, category].flatMap((c) => Object.values(c?.names ?? {})).join(' ')),
      }
      return [category.id, view]
    }),
  )
}

export function useCategories(categories: Category[]) {
  const { i18n } = useTranslation()
  return useMemo(() => viewCategories(categories, i18n.language), [categories, i18n.language])
}

/** Finds parts of names in any of our languages; every typed word must be there. */
export function matchesCategory({ words }: CategoryView, query: string) {
  return plain(query)
    .split(/\s+/)
    .every((word) => words.includes(word))
}

/** The main categories of a kind, or those inside one of them, in their order. */
export const besideOf = <C extends { parent?: number; kind: CategoryKind }>(all: C[], kind: CategoryKind, parent?: number): C[] =>
  all.filter((c) => c.kind === kind && c.parent === parent)

/** The category at another place among those beside it, as the server does it. */
export function moveCategory<C extends { id: number; parent?: number; kind: CategoryKind }>(all: C[], moved: C, to: number): C[] {
  const beside = besideOf(all, moved.kind, moved.parent)
  const ordered = moveItem(beside, beside.findIndex((c) => c.id === moved.id), to)
  let next = 0
  return all.map((c) => (c.kind === moved.kind && c.parent === moved.parent ? ordered[next++] : c))
}

/** Parents in their order, each followed by the ones inside it. */
export function categoryTree<C extends { id: number; parent?: number; kind: CategoryKind }>(all: C[], kind: CategoryKind): C[] {
  const own = all.filter((c) => c.kind === kind)
  return own.filter((c) => c.parent === undefined).flatMap((c) => [c, ...own.filter((child) => child.parent === c.id)])
}
