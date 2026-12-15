import { expect, fn, screen } from 'storybook/test'

import { people } from '#.storybook/fakeHousehold'
import preview from '#.storybook/preview'
import { PersonSheet } from '@/components/PersonSheet'

const meta = preview.meta({
  title: 'Blocks/PersonSheet',
  component: PersonSheet,
  parameters: { docs: { story: { inline: false, height: '640px' } } },
  args: { open: true, onClose: fn(), people, onSave: fn(() => Promise.resolve()), onRemove: fn() },
})

export const New = meta.story()
export const NewOnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })

export const NewWithLogin = meta.story({
  play: async ({ userEvent }) => {
    await userEvent.type(await screen.findByLabelText('Name'), 'Laura')
    await userEvent.click(screen.getByRole('switch'))
    await userEvent.type(await screen.findByLabelText('Username'), 'laura')
    await userEvent.type(screen.getByLabelText('Password'), 'a good password')
  },
})

export const UsernameTaken = meta.story({
  play: async ({ args, userEvent }) => {
    await userEvent.type(await screen.findByLabelText('Name'), 'Laura')
    await userEvent.click(screen.getByRole('switch'))
    await userEvent.type(await screen.findByLabelText('Username'), 'Janis')
    await userEvent.type(screen.getByLabelText('Password'), 'a good password')
    await screen.findByRole('alert')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await expect(args.onSave).not.toHaveBeenCalled()
  },
})

/** Nobody can lock themselves out. */
export const Yourself = meta.story({
  args: { person: people[0] },
  play: async () => {
    await expect(await screen.findByRole('switch')).toBeDisabled()
  },
})

/** A forgotten password gets a new one here. */
export const WithLogin = meta.story({ args: { person: people[1] } })

export const OwnsAccounts = meta.story({ args: { person: { ...people[2], accounts: 1 } } })

export const CanBeRemoved = meta.story({
  args: { person: people[2] },
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Remove' }))
    await screen.findByRole('alertdialog')
  },
})
