import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, unwrap } from './client'

const UPDATE_KEY = ['update'] as const

/** The newer version the app knows of. The server looks for one by itself once a day. */
export function useUpdate() {
  return useQuery({
    queryKey: UPDATE_KEY,
    queryFn: () => unwrap(api.GET('/api/update')),
    refetchInterval: 60 * 60 * 1000,
  })
}

export function useCheckForUpdate() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => unwrap(api.POST('/api/update/check')),
    onSuccess: (update) => queryClient.setQueryData(UPDATE_KEY, update),
  })
}

/** Resolves when the installer has started; the app then quits and comes back updated. */
export function useInstallUpdate() {
  return useMutation({ mutationFn: () => unwrap(api.POST('/api/update/install')) })
}

/** The version of the running server, or undefined while it is being replaced. */
export async function runningVersion(): Promise<string | undefined> {
  try {
    const { data } = await api.GET('/api/health')
    return data?.version
  } catch {
    return undefined
  }
}
