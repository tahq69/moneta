import { QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ThemeProvider } from 'next-themes'

import type { Session, User } from '@/api/session'
import App from '@/App'
import { TooltipProvider } from '@/components/ui/tooltip'
import i18n from '@/lib/i18n'
import { queryClient } from '@/lib/query'

const anna: User = { id: 1, username: 'anna', displayName: 'Anna', language: 'ru', theme: 'dark', recentCategories: 4 }

/** Answers API calls by "METHOD path"; a missing one is a 401. Returns the requests made. */
function fakeApi(answers: Record<string, { status?: number; body: unknown }>) {
  const requests: Request[] = []
  vi.stubGlobal('fetch', (request: Request) => {
    requests.push(request)
    const { pathname } = new URL(request.url)
    const answer = answers[`${request.method} ${pathname}`] ?? { status: 401, body: { detail: 'Please log in' } }
    return Promise.resolve(Response.json(answer.body, { status: answer.status ?? 200 }))
  })
  return requests
}

const session = (s: Partial<Session>) => ({ body: { setupRequired: false, version: '1.2.3', ...s } })

function show() {
  render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider attribute="class">
        <TooltipProvider>
          <App />
        </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  )
}

beforeEach(async () => {
  // jsdom has no matchMedia; the themes ask it for the colours.
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  }))
  vi.stubGlobal('scrollTo', () => {})
  localStorage.clear()
  queryClient.clear()
  await i18n.changeLanguage('en')
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('App', () => {
  it('starts with the first run, in English', async () => {
    fakeApi({ 'GET /api/session': session({ setupRequired: true }) })
    show()
    expect(await screen.findByRole('heading', { name: 'Welcome to Moneta' })).toBeInTheDocument()
  })

  it('sends a backup to restore as it is, and shows the login afterwards', async () => {
    // The first run until the backup is in place, then the login.
    let restored = false
    const requests: Request[] = []
    vi.stubGlobal('fetch', async (request: Request) => {
      requests.push(request)
      const { pathname } = new URL(request.url)
      if (pathname === '/api/setup/restore') {
        restored = true
        return new Response(null, { status: 204 })
      }
      return Response.json({ setupRequired: !restored, version: '1.2.3' })
    })
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    fireEvent.click(await screen.findByRole('button', { name: /Restore from a backup/ }))
    const bytes = new Uint8Array([0x53, 0x51, 0x4c, 0x00, 0xff])
    fireEvent.change(await screen.findByLabelText('Backup file'), {
      target: { files: [new File([bytes], 'moneta-20260305-100000-daily.db')] },
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Restore' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Log in' }))
    expect(await screen.findByLabelText('Username')).toBeInTheDocument()

    const sent = requests.find((r) => new URL(r.url).pathname === '/api/setup/restore')
    expect(sent?.headers.get('Content-Type')).toBe('application/octet-stream')
    expect(new Uint8Array(await sent!.arrayBuffer())).toEqual(bytes)
  })

  it("shows the login in the household's language", async () => {
    fakeApi({ 'GET /api/session': session({ defaultLanguage: 'lv' }) })
    show()
    expect(await screen.findByRole('heading', { name: 'Pieslēgties' })).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('lv')
  })

  it('shows why the login failed, asks in the chosen language, then opens the app as the user likes it', async () => {
    const answers: Parameters<typeof fakeApi>[0] = {
      'GET /api/session': session({}),
      'POST /api/session': { status: 401, body: { detail: 'Wrong, try again' } },
    }
    const requests = fakeApi(answers)
    show()
    fireEvent.change(await screen.findByLabelText('Username'), { target: { value: 'anna' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret password' } })
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong, try again')
    expect(requests.at(-1)?.headers.get('Accept-Language')).toBe('en')

    answers['POST /api/session'] = { body: anna }
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret password' } })
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Обзор' })).toBeInTheDocument()
    await waitFor(() => expect(document.documentElement).toHaveClass('dark'))
  })

  it('gives each person their own choices after logging in on the same computer', async () => {
    const answers: Parameters<typeof fakeApi>[0] = {
      'GET /api/session': session({}),
      'POST /api/session': { body: anna },
      'DELETE /api/session': { body: null },
    }
    fakeApi(answers)
    show()
    const logIn = async () => {
      fireEvent.change(await screen.findByLabelText(/^(Username|Имя пользователя)$/), { target: { value: 'x' } })
      fireEvent.change(screen.getByLabelText(/^(Password|Пароль)$/), { target: { value: 'secret password' } })
      fireEvent.click(screen.getByRole('button', { name: /^(Log in|Войти)$/ }))
    }
    await logIn()
    await waitFor(() => expect(document.documentElement).toHaveClass('dark'))
    expect(document.documentElement.lang).toBe('ru')

    // Anna leaves, Juris logs in.
    await act(() => queryClient.resetQueries())
    answers['POST /api/session'] = { body: { ...anna, id: 2, language: 'lv', theme: 'light' } satisfies User }
    await logIn()
    await waitFor(() => expect(document.documentElement).toHaveClass('light'))
    expect(document.documentElement.lang).toBe('lv')
  })

  it('says what to do when the server does not answer', async () => {
    queryClient.setDefaultOptions({ queries: { retry: false } })
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
    show()
    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach Moneta')
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })
})
