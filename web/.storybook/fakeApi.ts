import type { paths } from '@/api/schema'
import type { Session, Theme, User } from '@/api/session'
import type { Language } from '@/lib/i18n'

// Stories run without the Go server: this answers the API calls instead. The types come from
// the generated schema, so a change of the API breaks the stories that no longer fit it.

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete'
type Path = keyof paths & string

/** "GET /api/session" and so on, for every operation of the API. */
export type Operation = {
  [P in Path]: { [M in Method]: paths[P][M] extends { responses: unknown } ? `${Uppercase<M>} ${P}` : never }[Method]
}[Path]

type Data<O> = O extends { responses: { 200: { content: { 'application/json': infer D } } } } ? D : null
type AnswerTo<O extends Operation> = O extends `${infer M} ${infer P}`
  ? P extends Path
    ? Lowercase<M> extends Method
      ? Data<paths[P][Lowercase<M>]>
      : never
    : never
  : never

type Handler = (request: Request) => Response | Promise<Response>

/** For each operation the data of a successful answer, or a function such as `fails(…)`. */
export type Answers = { [O in Operation]?: AnswerTo<O> | Handler }

/** The server refuses, with a message for the user. */
export const fails =
  (detail: string, status = 400): Handler =>
  () =>
    Response.json({ status, detail }, { status })

/** The answer never comes: shows how waiting looks. */
export const hangs: Handler = () => new Promise(() => {})

/** Nothing listens: the app was closed. */
export const serverDown: Handler = () => Promise.reject(new TypeError('Failed to fetch'))

const VERSION = '0.1.0'
export const loggedOut: Session = { setupRequired: false, version: VERSION, defaultLanguage: 'en' }
export const firstRun: Session = { setupRequired: true, version: VERSION }

/** Anna is logged in. Changes to the profile and the login are remembered until the story restarts. */
function defaultAnswers(language: Language, theme: Theme): Answers {
  const anna: User = { id: 1, username: 'anna', displayName: 'Anna', language, theme }
  let user: User | undefined = anna
  const logIn: Handler = () => Response.json((user = anna))
  return {
    'GET /api/health': { status: 'ok', version: VERSION },
    'GET /api/session': () => Response.json({ setupRequired: false, version: VERSION, user } satisfies Session),
    'POST /api/session': logIn,
    'POST /api/setup': logIn,
    'DELETE /api/session': () => {
      user = undefined
      return new Response(null, { status: 204 })
    },
    'PATCH /api/profile': async (request) =>
      Response.json((user = { ...(user ?? anna), ...((await request.json()) as Partial<User>) })),
    'PUT /api/profile/password': null,
    'GET /api/update': { enabled: true, checkedAt: '2026-03-05T10:00:00Z' },
    'POST /api/update/check': { enabled: true, checkedAt: '2026-03-06T08:30:00Z' },
    'POST /api/update/install': null,
  }
}

/** Replaces `fetch` for /api until the returned function is called. */
export function installFakeApi(answers: Answers = {}, language: Language, theme: Theme): () => void {
  const all = { ...defaultAnswers(language, theme), ...answers }
  const realFetch = window.fetch

  window.fetch = async (input, init) => {
    const request = new Request(input, init)
    const { pathname } = new URL(request.url)
    if (!pathname.startsWith('/api/')) return realFetch(input, init)

    const operation = `${request.method} ${pathname}`
    const answer = all[operation as Operation]
    if (answer === undefined) return fails(`No fake answer for ${operation}, see .storybook/fakeApi.ts`, 501)(request)
    if (typeof answer === 'function') return answer(request)
    return answer === null ? new Response(null, { status: 204 }) : Response.json(answer)
  }
  return () => {
    window.fetch = realFetch
  }
}
