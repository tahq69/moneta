import { expect, screen, userEvent } from 'storybook/test'

import { openMenu } from '#.storybook/a11y'
import preview from '#.storybook/preview'
import { PageStory } from '#.storybook/PageStory'
import { fails } from '#.storybook/fakeApi'

const newer = {
  enabled: true,
  checkedAt: '2026-03-05T10:00:00Z',
  available: { version: '0.2.0', notes: ['Debts now have their own page.', 'Faster start.'] },
}

const meta = preview.meta({
  title: 'Pages/Settings',
  component: PageStory,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '700px' } } },
  play: async ({ canvas }) => {
    await canvas.findByRole('heading', { level: 1 })
  },
})

export const General = meta.story({ args: { path: '/settings/general' } })

export const GeneralUpdateAvailable = meta.story({
  args: { path: '/settings/general' },
  parameters: { api: { 'GET /api/update': newer } },
  play: async ({ canvas }) => {
    await canvas.findByRole('button', { name: 'Update now' })
  },
})

export const GeneralUpdateFailed = meta.story({
  args: { path: '/settings/general' },
  parameters: {
    api: {
      'GET /api/update': newer,
      'POST /api/update/install': fails('The update could not be downloaded. Check the internet and try again.', 503),
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Update now' }))
    await canvas.findByRole('alert')
  },
})

/** A build that does not update itself. */
export const GeneralWithoutUpdates = meta.story({
  args: { path: '/settings/general' },
  parameters: { api: { 'GET /api/update': { enabled: false } } },
})

export const Profile = meta.story({ args: { path: '/settings/profile' } })

export const ProfileOnPhone = meta.story({
  args: { path: '/settings/profile' },
  globals: { viewport: { value: 'phone' } },
})

/** The profile and the menu at the top show and change the same choices. */
export const ProfileAndMenuAgree = meta.story({
  args: { path: '/settings/profile' },
  parameters: { a11y: openMenu },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole('combobox', { name: /Language/ }))
    await userEvent.click(await screen.findByRole('option', { name: 'Latviešu' }))

    await userEvent.click(canvas.getByRole('button', { name: 'Valoda, izskats un konts' }))
    await expect(await screen.findByRole('menuitemradio', { name: 'Latviešu' })).toBeChecked()
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Tumšs' }))

    await expect(await canvas.findByRole('combobox', { name: /Izskats/ })).toHaveTextContent('Tumšs')
  },
})

export const ProfileWrongPassword = meta.story({
  args: { path: '/settings/profile' },
  parameters: { api: { 'PUT /api/profile/password': fails('The current password is wrong.') } },
  play: async ({ canvas }) => {
    await userEvent.type(await canvas.findByLabelText('Current password'), 'not my password')
    await userEvent.type(canvas.getByLabelText('New password'), 'a better password')
    await userEvent.type(canvas.getByLabelText('Repeat the password'), 'a better password')
    await userEvent.click(canvas.getByRole('button', { name: 'Change password' }))
    await canvas.findByRole('alert')
  },
})

export const Categories = meta.story({ args: { path: '/settings/categories' } })
export const Rules = meta.story({ args: { path: '/settings/rules' } })
export const Tags = meta.story({ args: { path: '/settings/tags' } })
export const ImportProfiles = meta.story({ args: { path: '/settings/import-profiles' } })
export const Members = meta.story({ args: { path: '/settings/members' } })
export const Backups = meta.story({ args: { path: '/settings/backups' } })
