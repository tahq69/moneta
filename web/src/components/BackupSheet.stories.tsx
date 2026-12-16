import { expect, fn, screen, waitFor, within } from 'storybook/test'

import { makeBackup } from '#.storybook/fakeComputer'
import preview from '#.storybook/preview'
import { BackupSheet } from '@/components/BackupSheet'

const now = { household: 'Our home', payments: 1_284, accounts: 5, newest: '2026-11-18' }
const backup = makeBackup('2026-11-11T06:12:00Z', 'auto')

const meta = preview.meta({
  title: 'Blocks/BackupSheet',
  component: BackupSheet,
  parameters: { docs: { story: { inline: false, height: '650px' } } },
  args: {
    open: true,
    onClose: fn(),
    backup,
    now,
    onLook: () => Promise.resolve({ ...now, payments: 1_263, newest: '2026-11-10' }),
    onRestore: fn(),
    onDownload: fn(),
    onDelete: fn(),
  },
})

/** What it would take away is said before anything happens, and again in the question. */
export const Default = meta.story({
  play: async ({ args, userEvent }) => {
    const sheet = within(await screen.findByRole('dialog', { name: 'Backup' }))
    await sheet.findByText('21 payments are not in the backup. You can import them again later.')
    await userEvent.click(sheet.getByRole('button', { name: 'Restore this backup' }))
    const question = within(await screen.findByRole('alertdialog'))
    await expect(args.onRestore).not.toHaveBeenCalled()
    await userEvent.click(question.getByRole('button', { name: 'Restore' }))
    await waitFor(() => expect(args.onRestore).toHaveBeenCalledWith(backup))
  },
})
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })

export const Looking = meta.story({ args: { onLook: () => new Promise(() => {}) } })

/** Nothing has changed since. */
export const NothingMissing = meta.story({ args: { onLook: () => Promise.resolve(now) } })

/** It cannot be restored, but it can be deleted. */
export const Damaged = meta.story({
  args: { onLook: () => Promise.reject(new Error('This backup is damaged. Choose an older one.')) },
  play: async ({ args, userEvent }) => {
    const sheet = within(await screen.findByRole('dialog'))
    await sheet.findByText('This backup is damaged. Choose an older one.')
    await expect(sheet.queryByRole('button', { name: 'Restore this backup' })).not.toBeInTheDocument()
    await userEvent.click(sheet.getByRole('button', { name: 'Delete' }))
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(args.onDelete).toHaveBeenCalledWith(backup))
  },
})

export const FromFile = meta.story({ args: { backup: undefined } })

/** The budget of another family, for example of the parents. */
export const OtherHousehold = meta.story({
  args: { backup: undefined, onLook: () => Promise.resolve({ household: 'Riverside 5', payments: 212, accounts: 3, newest: '2026-06-30' }) },
  play: async ({ userEvent }) => {
    const sheet = within(await screen.findByRole('dialog', { name: 'Restore from a file' }))
    await userEvent.upload(sheet.getByLabelText('Backup file'), new File(['x'], 'moneta-parents.db'))
    await sheet.findByText('This is the budget of “Riverside 5”')
  },
})
