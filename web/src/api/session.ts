import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { CATEGORIES } from './categories'
import { api, SESSION_KEY, unwrap } from './client'
import type { components } from './schema'

type Schemas = components['schemas']
export type Session = Schemas['SessionOutputBody']
export type User = Schemas['User']
export type Theme = User['theme']

export function useSession() {
  return useQuery({ queryKey: SESSION_KEY, queryFn: () => unwrap(api.GET('/api/session')) })
}

/** Puts the changed user into the session without asking the server again. */
function useSetUser() {
  const queryClient = useQueryClient()
  return (user: User) =>
    queryClient.setQueryData<Session>(SESSION_KEY, (old) => old && { ...old, setupRequired: false, user })
}

/**
 * The first run. The answer logs in, but the session is not changed yet: the wizard shows its last
 * page first, and `useEnterApp` lets the app take over when people leave it.
 */
export function useSetUp() {
  return useMutation({
    mutationFn: (body: Schemas['SetupInputBody']) => unwrap(api.POST('/api/setup', { body })),
  })
}

/** The first run with a backup instead. Afterwards everybody logs in with the logins in it. */
export function useRestoreFirstRun() {
  return useMutation({
    mutationFn: async (file: File) => {
      const bytes = await file.arrayBuffer()
      return unwrap(
        api.POST('/api/setup/restore', {
          // The bytes as they are; the generated type says string for any bytes.
          body: bytes as unknown as string,
          bodySerializer: (body) => body as unknown as ArrayBuffer,
          headers: { 'Content-Type': 'application/octet-stream' },
        }),
      )
    },
  })
}

/** Leaves the first run: asks the server who is logged in, which shows the app or the login. */
export function useEnterApp() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: SESSION_KEY })
}

export function useLogIn() {
  return useMutation({
    mutationFn: (body: Schemas['LoginInputBody']) => unwrap(api.POST('/api/session', { body })),
    onSuccess: useSetUser(),
  })
}

export function useLogOut() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => unwrap(api.DELETE('/api/session')),
    // Forget everything: the next person to log in must not see this one's data.
    onSuccess: () => queryClient.resetQueries(),
  })
}

export function useUpdateProfile() {
  const queryClient = useQueryClient()
  const setUser = useSetUser()
  return useMutation({
    mutationFn: (body: Schemas['UpdateProfileInputBody']) => unwrap(api.PATCH('/api/profile', { body })),
    onSuccess: async (user, { recentCategories }) => {
      setUser(user)
      // The server cuts "Used lately" to this number.
      if (recentCategories !== undefined) await queryClient.invalidateQueries({ queryKey: CATEGORIES })
    },
  })
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (body: Schemas['ChangePasswordInputBody']) => unwrap(api.PUT('/api/profile/password', { body })),
  })
}
