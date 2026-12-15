import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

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

export function useSetUp() {
  return useMutation({
    mutationFn: (body: Schemas['SetupInputBody']) => unwrap(api.POST('/api/setup', { body })),
    onSuccess: useSetUser(),
  })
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
  return useMutation({
    mutationFn: (body: Schemas['UpdateProfileInputBody']) => unwrap(api.PATCH('/api/profile', { body })),
    onSuccess: useSetUser(),
  })
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (body: Schemas['ChangePasswordInputBody']) => unwrap(api.PUT('/api/profile/password', { body })),
  })
}
