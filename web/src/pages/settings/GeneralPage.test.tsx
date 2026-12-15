import { QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

import '@/lib/i18n'
import { SESSION_KEY } from '@/api/client'
import { queryClient } from '@/lib/query'
import { GeneralPage } from '@/pages/settings/GeneralPage'

type Answers = Record<string, () => Response>

function show(answers: Answers) {
  vi.stubGlobal('fetch', (request: Request) =>
    Promise.resolve(answers[`${request.method} ${new URL(request.url).pathname}`]()),
  )
  queryClient.clear()
  queryClient.setQueryData(SESSION_KEY, { setupRequired: false, version: '1.0.0' })
  render(
    <QueryClientProvider client={queryClient}>
      <GeneralPage />
    </QueryClientProvider>,
  )
}

const newer = () => Response.json({ enabled: true, available: { version: '1.1.0', notes: ['Faster start'] } })

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Updates in Settings', () => {
  it('are hidden in developer builds', async () => {
    show({ 'GET /api/update': () => Response.json({ enabled: false }) })
    expect(await screen.findByText('Version 1.0.0')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Check for updates' })).not.toBeInTheDocument()
  })

  it('can be looked for, and show what is new', async () => {
    show({ 'GET /api/update': () => Response.json({ enabled: true }), 'POST /api/update/check': newer })
    fireEvent.click(await screen.findByRole('button', { name: 'Check for updates' }))
    expect(await screen.findByText('Version 1.1.0 is available.')).toBeInTheDocument()
    expect(screen.getByText('Faster start')).toBeInTheDocument()
  })

  it('cover the page while installing', async () => {
    show({ 'GET /api/update': newer, 'POST /api/update/install': () => new Response(null, { status: 204 }) })
    fireEvent.click(await screen.findByRole('button', { name: 'Update now' }))
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('Updating Moneta')
  })

  it('explain a failed update and let the user go on', async () => {
    show({
      'GET /api/update': newer,
      'POST /api/update/install': () => Response.json({ detail: 'Not installed' }, { status: 503 }),
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Update now' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Not installed')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })
})
