import { userEvent } from 'storybook/test'

import { fails, loggedOut } from '#.storybook/fakeApi'
import preview from '#.storybook/preview'
import { LoginPage } from '@/pages/LoginPage'

const meta = preview.meta({
  title: 'Pages/Login',
  component: LoginPage,
  parameters: {
    layout: 'fullscreen',
    docs: { story: { inline: false, height: '600px' } },
    api: { 'GET /api/session': loggedOut },
  },
})

export const Default = meta.story()
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })

export const WrongPassword = meta.story({
  parameters: { api: { 'POST /api/session': fails('Wrong username or password. Try again.', 401) } },
  play: async ({ canvas }) => {
    await userEvent.type(canvas.getByLabelText('Username'), 'anna')
    await userEvent.type(canvas.getByLabelText('Password'), 'not my password')
    await userEvent.click(canvas.getByRole('button', { name: 'Log in' }))
    await canvas.findByRole('alert')
  },
})

/** After a few wrong ones people wait: nobody at home can guess a password. */
export const TooManyTries = meta.story({
  parameters: { api: { 'POST /api/session': fails('Too many wrong passwords. Wait a minute and try again.', 429) } },
  play: async ({ canvas }) => {
    await userEvent.type(canvas.getByLabelText('Username'), 'anna')
    await userEvent.type(canvas.getByLabelText('Password'), 'not my password')
    await userEvent.click(canvas.getByRole('button', { name: 'Log in' }))
    await canvas.findByText(/^Too many wrong passwords/)
  },
})
