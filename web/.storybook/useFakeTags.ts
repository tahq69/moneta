import { useState } from 'react'

import { daysOf, monthsBetween, type ReportFilters, type Tag, type TagCost, type TagFields, type TagReport } from '@/lib/tags'
import type { Transaction } from '@/lib/transactions'

import { tags as someTags } from './fakeTags'
import { summarize, type useFakeTransactions } from './useFakeTransactions'

type Options = {
  tags?: Tag[]
  payments: ReturnType<typeof useFakeTransactions>
  /** Saving is refused with this message. */
  refuse?: string
}

const soon = () => new Promise((resolve) => setTimeout(resolve, 200))
const has = (x: Transaction, tag: number) => !!x.tags?.some(({ id }) => id === tag)
const total = (list: Transaction[]) => list.reduce((sum, x) => sum + x.amount - (x.fee ?? 0), 0)

/** Tags, what they cost and their actions, on a list that lives as long as the story. Stands in for the server. */
export function useFakeTags({ tags: some = someTags, payments, refuse }: Options) {
  const [saved, setTags] = useState(some)
  const { categories } = payments
  const all = payments.everything.toSorted((a, b) => b.date.localeCompare(a.date))
  const tags = saved.map((tag) => ({ ...tag, payments: all.filter((x) => has(x, tag.id)).length }))

  async function answer() {
    await soon()
    if (refuse) throw new Error(refuse)
  }
  async function add(fields: TagFields): Promise<Tag> {
    await answer()
    const tag = { ...fields, id: Math.max(0, ...saved.map((t) => t.id)) + 1, payments: 0, rules: 0 }
    setTags((list) => [...list, tag])
    return tag
  }

  function report(id: number, filters: ReportFilters): TagReport | undefined {
    const tag = tags.find((t) => t.id === id)
    if (!tag) return undefined
    const own = all.filter((x) => has(x, id))
    const days = daysOf(filters.period)
    const inPeriod = own.filter((x) => !days || (x.date >= days.from && x.date <= days.to))
    const isOf = (x: Transaction) => {
      if (filters.category === undefined) return true
      if (x.transfer) return false
      if (filters.category === 'debts') return !!x.debt
      if (filters.category === 'none') return x.category === undefined && !x.debt
      return x.category === filters.category || categories.find((c) => c.id === x.category)?.parent === filters.category
    }
    const inMonth = (x: Transaction) => !filters.month || x.date.startsWith(filters.month)
    const counted = inPeriod.filter((x) => !x.transfer)
    const { spent, income, parts } = summarize(inPeriod.filter(inMonth), categories)
    const last = inPeriod.at(0)?.date
    const first = inPeriod.at(-1)?.date
    return {
      tag,
      years: [...new Set(own.map((x) => Number(x.date.slice(0, 4))))],
      from: first,
      to: last,
      spent,
      back: income,
      count: counted.filter(inMonth).length,
      parts,
      months:
        first && last
          ? monthsBetween(first, last).map((month) => ({
              month,
              amount: -total(counted.filter((x) => x.date.startsWith(month) && isOf(x))) || 0,
            }))
          : [],
      payments: inPeriod.filter((x) => inMonth(x) && isOf(x)),
    }
  }

  return {
    tags,
    costs: tags.map((tag): TagCost => {
      const own = all.filter((x) => has(x, tag.id))
      return { ...tag, cost: -total(own.filter((x) => !x.transfer)) || 0, from: own.at(-1)?.date, to: own[0]?.date }
    }),
    report,
    onNew: add,
    actions: {
      async onSave(fields: TagFields, old?: Tag) {
        if (!old) return add(fields)
        await answer()
        setTags((list) => list.map((tag) => (tag.id === old.id ? { ...tag, ...fields } : tag)))
      },
      async onArchive({ id }: Tag, archived: boolean) {
        await answer()
        setTags((list) => list.map((tag) => (tag.id === id ? { ...tag, archived } : tag)))
      },
      async onDelete({ id }: Tag) {
        await answer()
        const { undo } = payments.change((x) => (has(x, id) ? { ...x, tags: x.tags!.filter((link) => link.id !== id) } : x))
        setTags((list) => list.filter((tag) => tag.id !== id))
        return {
          undo: async () => {
            await undo()
            setTags(saved)
          },
        }
      },
    },
  }
}
