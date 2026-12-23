import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'

import type { Done } from '@/lib/rules'
import type { ReportFilters, Tag, TagCost, TagFields, TagReport } from '@/lib/tags'

import { CATEGORIES, TRANSACTIONS } from './categories'
import { api, unwrap } from './client'
import type { components } from './schema'
import { fromApi as transactionFromApi, partFromApi } from './transactions'

type Schemas = components['schemas']
type Undoable = Pick<Done, 'undo'>

export const TAGS = ['tags'] as const
/** The same as in ./rules: rules know what they tagged. */
const RULES = ['rules'] as const

/** The API sends no `archived` for a tag that is not archived. */
const fromApi = ({ archived, from, to, ...tag }: Schemas['Tag']): TagCost => ({
  ...tag,
  archived: archived || undefined,
  from: from || undefined,
  to: to || undefined,
})

/** All tags, also the archived ones, with what each cost; the pages that offer them leave the archived out. */
export function useTags() {
  return useQuery({
    queryKey: TAGS,
    queryFn: async () => (await unwrap(api.GET('/api/tags'))).tags.map(fromApi),
  })
}

const categoryOf = (category: ReportFilters['category']) => (category === undefined ? undefined : String(category))

/** What a tag cost. The old report stays while the next one for other filters is on its way. */
export function useTagReport(id: number, { period, month, category }: ReportFilters, ruleOf?: (id: number) => string | undefined) {
  return useQuery({
    queryKey: [...TAGS, 'report', id, period, month, category],
    queryFn: async (): Promise<TagReport> => {
      const { tag, from, to, parts, payments, ...report } = await unwrap(
        api.GET('/api/tags/{id}/report', { params: { path: { id }, query: { period, month, category: categoryOf(category) } } }),
      )
      return {
        ...report,
        tag: fromApi(tag),
        from: from || undefined,
        to: to || undefined,
        parts: parts.map(partFromApi),
        payments: payments.map((x) => transactionFromApi(x, ruleOf)),
      }
    },
    placeholderData: keepPreviousData,
  })
}

export function useTagActions() {
  const queryClient = useQueryClient()
  // Tags show in the payments, in the rules (what they tagged) and in the reports; they change no category.
  const changed = async <T>(call: Promise<T>) => {
    const result = await call
    await Promise.all(
      [TAGS, TRANSACTIONS, RULES, CATEGORIES].map((queryKey) => queryClient.invalidateQueries({ queryKey, refetchType: 'all' })),
    )
    return result
  }
  const done = async (call: Promise<Schemas['DoneBody']>): Promise<Undoable> => {
    const { undo } = await changed(call)
    return { undo: () => changed(unwrap(api.POST('/api/undo/{id}', { params: { path: { id: undo } } }))) }
  }
  const create = async (body: TagFields): Promise<Tag> => fromApi(await changed(unwrap(api.POST('/api/tags', { body }))))

  return {
    create,
    save: async (fields: TagFields, old?: Tag) => {
      if (!old) return create(fields)
      await changed(unwrap(api.PUT('/api/tags/{id}', { params: { path: { id: old.id } }, body: fields })))
    },
    archive: ({ id }: Tag, archived: boolean) =>
      changed(unwrap(api.PUT('/api/tags/{id}/archived', { params: { path: { id } }, body: { archived } }))),
    /** The payments keep everything but the tag; the way back brings the tag with them. */
    remove: ({ id }: Tag) => done(unwrap(api.DELETE('/api/tags/{id}', { params: { path: { id } } }))),
    /** Gives these payments the tag, or takes it away. A tag that people took off is not added again by rules. */
    set: (payments: number[], tags: number[], on: boolean) =>
      done(unwrap(api.PUT('/api/tag-payments', { body: { payments, tags, on } }))),
  }
}
