import { useQuery, useQueryClient } from '@tanstack/react-query'

import type { Category, CategoryFields } from '@/lib/categories'
import type { CategoryIconName } from '@/lib/categoryIcons'

import { api, unwrap } from './client'
import type { components } from './schema'

type Schemas = components['schemas']

export const CATEGORIES = ['categories'] as const
/** Every list of payments: they show the categories, and their sums change with them. */
export const TRANSACTIONS = ['transactions'] as const

export const fromApi = ({ $schema: _, icon, ready: _ready, ...category }: Schemas['Category']): Category => ({
  ...category,
  icon: icon as CategoryIconName,
})

/**
 * The categories of the household and the ids of those chosen last, the newest first. `notRecorded` is what a count of
 * the cash gives money that is missing; money that came from somewhere is a transfer from an own account.
 */
export function useCategoryList() {
  return useQuery({
    queryKey: CATEGORIES,
    queryFn: async () => {
      const { categories, recent } = await unwrap(api.GET('/api/categories'))
      return {
        categories: categories.map(fromApi),
        recent,
        notRecorded: { out: categories.find((c) => c.ready === 'cash-not-recorded')?.id },
      }
    },
  })
}

export function useCategoryActions() {
  const queryClient = useQueryClient()
  const changed = async <T>(call: Promise<T>) => {
    const result = await call
    await Promise.all([CATEGORIES, TRANSACTIONS].map((queryKey) => queryClient.invalidateQueries({ queryKey })))
    return result
  }
  return {
    save: (body: CategoryFields, category?: Category) =>
      changed(
        category
          ? unwrap(api.PUT('/api/categories/{id}', { params: { path: { id: category.id } }, body }))
          : unwrap(api.POST('/api/categories', { body })),
      ),
    move: ({ id }: Category, position: number) =>
      changed(unwrap(api.PUT('/api/categories/{id}/position', { params: { path: { id } }, body: { position } }))),
    remove: ({ id }: Category, to?: number) =>
      changed(unwrap(api.DELETE('/api/categories/{id}', { params: { path: { id }, query: { to } } }))),
  }
}
