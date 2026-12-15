import { userEvent } from 'storybook/test'

import { firstRun } from '#.storybook/fakeApi'
import preview from '#.storybook/preview'
import { SetupPage } from '@/pages/SetupPage'

const meta = preview.meta({
  title: 'Pages/First run',
  component: SetupPage,
  parameters: {
    layout: 'fullscreen',
    docs: { story: { inline: false, height: '850px' } },
    api: { 'GET /api/session': firstRun },
  },
})

export const Default = meta.story()
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })

export const DifferentPasswords = meta.story({
  play: async ({ canvas }) => {
    await userEvent.type(canvas.getByLabelText('Name of your household'), 'Our home')
    await userEvent.type(canvas.getByLabelText('Your name'), 'Anna')
    await userEvent.type(canvas.getByLabelText('Username'), 'anna')
    await userEvent.type(canvas.getByLabelText('Password'), 'a good password')
    await userEvent.type(canvas.getByLabelText('Repeat the password'), 'another password')
    await userEvent.click(canvas.getByRole('button', { name: 'Start' }))
    await canvas.findByRole('alert')
  },
})
