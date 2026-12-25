import { backupsUntil, computer, folders } from '#.storybook/fakeComputer'
import { accounts as familyAccounts, people as family } from '#.storybook/fakeHousehold'
import type { components, paths } from '@/api/schema'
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

type Schemas = components['schemas']

/** The id at the end of an address such as /api/accounts/3. */
const idOf = (request: Request) => Number(new URL(request.url).pathname.split('/').at(-1))

/** The invented family of fakeHousehold.ts as the server would send it. Changes last until the story restarts. */
function household() {
  let people: Schemas['Person'][] = family.map((p) => ({
    id: p.id,
    name: p.name,
    username: p.username ?? '',
    active: !!p.active,
    you: !!p.you,
    accounts: familyAccounts.filter((a) => a.owner === p.id).length,
  }))
  let accounts: Schemas['Account'][] = familyAccounts.map((a) => ({
    id: a.id,
    owner: a.owner === 'shared' ? undefined : a.owner,
    bank: a.bank,
    type: a.type,
    label: a.label,
    openingBalance: a.openingBalance,
    tax: a.tax,
    since: a.since,
    balance: a.balance,
    archived: a.archived,
    hasPayments: a.hasPayments,
  }))
  const counted = () =>
    (people = people.map((p) => ({ ...p, accounts: accounts.filter((a) => a.owner === p.id).length })))
  const saved = async (request: Request, old?: Schemas['Account']) => {
    const fields = (await request.json()) as Schemas['AccountFields']
    const account = {
      ...fields,
      id: old?.id ?? Math.max(0, ...accounts.map((a) => a.id)) + 1,
      balance: (old?.balance ?? 0) - (old?.openingBalance ?? 0) + fields.openingBalance,
      archived: old?.archived ?? false,
      hasPayments: old?.hasPayments ?? false,
    }
    accounts = old ? accounts.map((a) => (a.id === old.id ? account : a)) : [...accounts, account]
    counted()
    return Response.json(account)
  }
  const person = async (request: Request, id?: number) => {
    const { name, login, username } = (await request.json()) as Schemas['PersonFields']
    const old = people.find((p) => p.id === id)
    const changed = { name, active: login, username: login ? username : (old?.username ?? '') }
    people = old
      ? people.map((p) => (p === old ? { ...p, ...changed } : p))
      : [...people, { id: Math.max(...people.map((p) => p.id)) + 1, you: false, accounts: 0, ...changed }]
    return new Response(null, { status: 204 })
  }
  const answers: Answers = {
    'GET /api/people': () => Response.json(people),
    'POST /api/people': (request) => person(request),
    'PUT /api/people/{id}': (request) => person(request, idOf(request)),
    'DELETE /api/people/{id}': (request) => {
      people = people.filter((p) => p.id !== idOf(request))
      return new Response(null, { status: 204 })
    },
    'GET /api/accounts': () => Response.json(accounts),
    'POST /api/accounts': (request) => saved(request),
    'PUT /api/accounts/{id}': (request) =>
      saved(
        request,
        accounts.find((a) => a.id === idOf(request)),
      ),
    'PUT /api/accounts/{id}/archived': async (request) => {
      const { archived } = (await request.json()) as { archived: boolean }
      accounts = accounts.map((a) => (a.id === idOf(request) ? { ...a, archived } : a))
      return new Response(null, { status: 204 })
    },
    'DELETE /api/accounts/{id}': (request) => {
      accounts = accounts.filter((a) => a.id !== idOf(request))
      counted()
      return new Response(null, { status: 204 })
    },
  }
  return answers
}

/** Anna is logged in. Changes to the profile and the login are remembered until the story restarts. */
function defaultAnswers(language: Language, theme: Theme): Answers {
  const anna: User = { id: 1, username: 'anna', displayName: 'Anna', language, theme, recentCategories: 4 }
  let user: User | undefined = anna
  const logIn: Handler = () => Response.json((user = anna))
  return {
    'GET /api/health': { status: 'ok', version: VERSION },
    'GET /api/session': () => Response.json({ setupRequired: false, version: VERSION, user } satisfies Session),
    'POST /api/session': logIn,
    'POST /api/setup': logIn,
    'POST /api/setup/restore': null,
    ...household(),
    'DELETE /api/session': () => {
      user = undefined
      return new Response(null, { status: 204 })
    },
    'PATCH /api/profile': async (request) =>
      Response.json((user = { ...(user ?? anna), ...((await request.json()) as Partial<User>) })),
    'PUT /api/profile/password': null,
    'GET /api/news': { releases: [], unseen: 0 },
    'POST /api/news/seen': null,
    'GET /api/computer': computer,
    'GET /api/backups': {
      today: '2026-03-05',
      backups: backupsUntil('2026-03-05'),
      folder: folders[0],
      folders,
      now: { household: 'Home', payments: 1240, accounts: 4, newest: '2026-03-04' },
    },
    'GET /api/update': { enabled: true, checkedAt: '2026-03-05T10:00:00Z' },
    'POST /api/update/check': { enabled: true, checkedAt: '2026-03-06T08:30:00Z' },
    'POST /api/update/install': null,
    'GET /api/debts': {
      today: '2026-03-05',
      debts: [],
      plan: { strategy: 'rate', extra: 0 },
      payoff: {
        plan: { interest: 0, interestBy: {}, months: [] },
        baseline: { interest: 0, interestBy: {}, months: [] },
        strategies: { one: { interest: 0 }, rate: { interest: 0 }, size: { interest: 0 } },
      },
      past: [],
      unknown: [],
    },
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
    // An exact answer, or one for a path with {id} in it.
    const key = (Object.keys(all) as Operation[]).find(
      (o) => o === operation || new RegExp('^' + o.replace(/\{[^}]+\}/g, '[^/]+') + '$').test(operation),
    )
    const answer = key && all[key]
    if (answer === undefined) return fails(`No fake answer for ${operation}, see .storybook/fakeApi.ts`, 501)(request)
    if (typeof answer === 'function') return answer(request)
    return answer === null ? new Response(null, { status: 204 }) : Response.json(answer)
  }
  return () => {
    window.fetch = realFetch
  }
}
