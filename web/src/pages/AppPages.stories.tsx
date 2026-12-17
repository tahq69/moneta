import preview from '#.storybook/preview'
import { PageStory } from '#.storybook/PageStory'
import { hangs, serverDown } from '#.storybook/fakeApi'

// The sections of the app, each inside the real layout. A section without its page yet shows
// the "nothing here yet" placeholder; its page gets its own stories file when it is designed.
const meta = preview.meta({
  title: 'Pages/App',
  component: PageStory,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '600px' } } },
  play: async ({ canvas }) => {
    await canvas.findByRole('heading', { level: 1 })
  },
})

export const Dashboard = meta.story({ args: { path: '/' } })
export const DashboardOnPhone = meta.story({ args: { path: '/' }, globals: { viewport: { value: 'phone' } } })
export const Transactions = meta.story({ args: { path: '/transactions' } })
export const Debts = meta.story({ args: { path: '/debts' } })
export const Savings = meta.story({ args: { path: '/savings' } })
export const Recurring = meta.story({ args: { path: '/recurring' } })
export const Reports = meta.story({ args: { path: '/reports' } })
export const Accounts = meta.story({ args: { path: '/accounts' } })
export const Import = meta.story({ args: { path: '/import' } })
export const NotFound = meta.story({ args: { path: '/no-such-page' } })

export const Starting = meta.story({
  args: { path: '/' },
  parameters: { api: { 'GET /api/session': hangs } },
  play: async ({ canvas }) => {
    await canvas.findByLabelText('Loading…')
  },
})

export const ServerDown = meta.story({
  args: { path: '/' },
  parameters: { api: { 'GET /api/session': serverDown } },
  play: async ({ canvas }) => {
    await canvas.findByRole('alert')
  },
})
