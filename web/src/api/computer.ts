import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import type { Computer } from '@/lib/computer'

import { api, unwrap } from './client'

const COMPUTER = ['computer'] as const
const NEWS = ['news'] as const

/** What belongs to this computer, and what each version brought. */
export function useComputer() {
  const computer = useQuery({ queryKey: COMPUTER, queryFn: () => unwrap(api.GET('/api/computer')) })
  const news = useNews()
  return {
    data: computer.data && news.data && { computer: computer.data, releases: news.data.releases },
    error: computer.error ?? news.error,
    refetch: () => Promise.all([computer.refetch(), news.refetch()]),
  }
}

export function useNews() {
  return useQuery({ queryKey: NEWS, queryFn: () => unwrap(api.GET('/api/news')) })
}

/** The person has read what the running version brought. */
export function useMarkNewsSeen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => unwrap(api.POST('/api/news/seen')),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: NEWS }),
  })
}

export function useComputerActions() {
  const queryClient = useQueryClient()
  const changed = () => queryClient.invalidateQueries({ queryKey: COMPUTER })
  const save = useMutation({
    mutationFn: (body: Partial<Pick<Computer, 'language' | 'startWithWindows'>>) =>
      unwrap(api.PATCH('/api/computer', { body })),
    onSuccess: changed,
  })
  const phone = useMutation({
    mutationFn: (on: boolean) => unwrap(api.PUT('/api/computer/phone', { body: { on } })),
    onSuccess: changed,
  })
  return {
    onSave: (change: Partial<Pick<Computer, 'language' | 'startWithWindows'>>) => save.mutateAsync(change),
    onPhone: (on: boolean) => phone.mutateAsync(on),
    onOpenFolder: () => void api.POST('/api/computer/open-folder', { body: { which: 'data' } }),
  }
}
