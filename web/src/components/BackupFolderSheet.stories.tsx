import { expect, fn, screen, waitFor, within } from 'storybook/test'

import { folders, picked } from '#.storybook/fakeComputer'
import preview from '#.storybook/preview'
import { BackupFolderSheet } from '@/components/BackupFolderSheet'

const meta = preview.meta({
  title: 'Blocks/BackupFolderSheet',
  component: BackupFolderSheet,
  parameters: { docs: { story: { inline: false, height: '700px' } } },
  args: {
    open: true,
    onClose: fn(),
    folder: folders[3],
    folders,
    onSave: fn(() => Promise.resolve()),
    onPick: () => Promise.resolve(picked),
  },
})

export const Default = meta.story({
  play: async ({ args, userEvent }) => {
    const sheet = within(await screen.findByRole('dialog', { name: 'Folder for backups' }))
    await userEvent.click(sheet.getByRole('radio', { name: /^OneDrive/ }))
    await userEvent.click(sheet.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(args.onSave).toHaveBeenCalledWith(folders[0]))
  },
})

/** Neither OneDrive nor another disk. */
export const OnlyThisComputer = meta.story({ args: { folders: folders.slice(2) } })

/** Windows shows its own window for that. */
export const Picking = meta.story({
  args: { onPick: () => new Promise(() => {}) },
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Look for another folder' }))
    await screen.findByText('Choose it in the window that Windows has just opened.')
  },
})

export const Picked = meta.story({
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Look for another folder' }))
    await waitFor(() => expect(screen.getByRole('radio', { name: /^Another folder/ })).toBeChecked())
  },
})

/** People closed the window of Windows: everything stays as it was. */
export const PickedNothing = meta.story({
  args: { onPick: () => Promise.resolve(undefined) },
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Look for another folder' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Look for another folder' })).toBeEnabled())
    await expect(screen.getByRole('radio', { name: /^Moneta's own folder/ })).toBeChecked()
  },
})

export const Refused = meta.story({
  args: { onSave: () => Promise.reject(new Error('Moneta cannot write into this folder. Choose another one.')) },
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole('radio', { name: /^USB stick/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByRole('alert')
  },
})
