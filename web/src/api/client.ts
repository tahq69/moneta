import createClient from 'openapi-fetch'

import { onThisPc } from '@/lib/device'
import i18n from '@/lib/i18n'
import { queryClient } from '@/lib/query'

import type { components, paths } from './schema'

// The one API client. Types come from the server's OpenAPI document
// (`task gen`); never hand-write API types.
export const api = createClient<paths>({
  baseUrl: window.location.origin,
  fetch: (request) => window.fetch(request), // looked up on each call, so tests can replace it
})

export const SESSION_KEY = ['session'] as const
const SESSION_PATH = '/api/session'

api.use({
  onRequest({ request }) {
    // The server translates its error messages into this language.
    request.headers.set('Accept-Language', i18n.language)
    return request
  },
  onResponse({ response, schemaPath }) {
    // The login ended (another device changed the password, 30 days passed): asking for
    // the session again brings up the login page. A wrong password is not that.
    if (response.status === 401 && schemaPath !== SESSION_PATH) {
      void queryClient.invalidateQueries({ queryKey: SESSION_KEY })
    }
  },
})

/** A problem the server explained in the user's language; show `message` as it is. */
export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

interface Result<T> {
  data?: T
  error?: components['schemas']['ErrorModel']
  response: Response
}

/** Returns the data of an API call or throws an error whose message can be shown. */
export async function unwrap<T>(call: Promise<Result<T>>): Promise<T> {
  let result: Result<T>
  try {
    result = await call
  } catch {
    // The request never got an answer. From a phone the reason is usually another one.
    throw new Error(i18n.t(onThisPc() ? 'app.serverDown' : 'app.serverDownPhone'))
  }
  if (!result.response.ok) {
    throw new ApiError(result.response.status, result.error?.detail || i18n.t('app.serverDown'))
  }
  return result.data as T
}
