import { expect, screen, waitFor, within } from 'storybook/test'

import { backupsUntil, folders } from '#.storybook/fakeComputer'
import { TODAY } from '#.storybook/fakeDebts'
import preview from '#.storybook/preview'
import { PrototypeStory } from '#.storybook/PrototypeStory'

const meta = preview.meta({
  title: 'Pages/Backups',
  component: PrototypeStory,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '1000px' } } },
  args: { path: '/settings/backups' },
})

const onPhone = { viewport: { value: 'phone' } }
const backups = backupsUntil(TODAY)

type Play = {
  canvas: ReturnType<typeof within>
  userEvent: { click: (element: HTMLElement) => Promise<void>; upload: (field: HTMLElement, file: File) => Promise<void> }
}

async function chooseFile({ canvas, userEvent }: Play, name: string) {
  await userEvent.click(await canvas.findByRole('button', { name: 'Restore from a file' }))
  const sheet = within(await screen.findByRole('dialog', { name: 'Restore from a file' }))
  await userEvent.upload(sheet.getByLabelText('Backup file'), new File(['x'], name))
  return sheet
}

/** First the only thing that matters: is the budget safe? */
export const Default = meta.story({
  play: async ({ canvas, userEvent }) => {
    await canvas.findByText(/^today, /i)
    await userEvent.click(canvas.getByRole('button', { name: /^Show \d+ more$/ }))
    await expect(canvas.getAllByRole('listitem').length).toBeGreaterThan(20)
  },
})
/** On the phone of somebody at home. Folders belong to the computer. */
export const OnPhone = meta.story({
  args: { onPhone: true },
  globals: onPhone,
  play: async ({ canvas }) => {
    await canvas.findByText('You can choose another folder on the computer where Moneta runs.')
    await expect(canvas.queryByRole('button', { name: 'Choose another folder' })).not.toBeInTheDocument()
  },
})

export const MakeOne = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Make a backup now' }))
    await screen.findByText('The backup is ready.')
    await canvas.findAllByRole('button', { name: /Made by you/ })
  },
})

/** The USB stick is in a drawer. Meanwhile Moneta keeps new ones on the computer. */
export const FolderMissing = meta.story({
  args: { folder: { ...folders[1], missing: true } },
  play: async ({ canvas }) => {
    await canvas.findByText('The folder for backups cannot be reached')
    await expect(canvas.queryByRole('button', { name: 'Open the folder' })).not.toBeInTheDocument()
  },
})

/** None for more than three days. */
export const TooOld = meta.story({
  args: { backups: backups.filter((b) => b.at < '2026-11-24') },
  play: async ({ canvas, userEvent }) => {
    await canvas.findByText('There is no new backup')
    await userEvent.click(canvas.getByRole('button', { name: 'Make a backup now' }))
    await waitFor(() => expect(canvas.queryByText('There is no new backup')).not.toBeInTheDocument())
  },
})

/** A broken disk would take the budget and its backups with it. */
export const OnlyOnThisComputer = meta.story({
  args: { folder: folders[3] },
  play: async ({ canvas, userEvent }) => {
    await canvas.findByText('They are only on this computer')
    await userEvent.click(canvas.getByRole('button', { name: 'Choose another folder' }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Folder for backups' }))
    await userEvent.click(sheet.getByRole('radio', { name: /^OneDrive/ }))
    await userEvent.click(sheet.getByRole('button', { name: 'Save' }))
    await screen.findByText('Backups are kept there from now on.')
    await waitFor(() => expect(canvas.queryByText('They are only on this computer')).not.toBeInTheDocument())
  },
})

/** Moneta was installed today. */
export const NoneYet = meta.story({
  args: { backups: [], folder: folders[3] },
  play: async ({ canvas }) => {
    await canvas.findByText('There is none yet')
    await expect(canvas.queryByRole('heading', { name: 'Your backups' })).not.toBeInTheDocument()
  },
})

/** Back to how it was a week ago. */
export const Restore = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^24 Nov/ }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Backup' }))
    await sheet.findByText(/not in the backup/)
    await userEvent.click(sheet.getByRole('button', { name: 'Restore this backup' }))
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Restore' }))
    await screen.findByRole('alertdialog', { name: 'Bringing your budget back…' })
    await screen.findByRole('alertdialog', { name: 'Your budget is back' }, { timeout: 3000 })
  },
})

export const Look = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^24 Nov/ }))
    await screen.findByRole('button', { name: 'Restore this backup' })
  },
})
export const LookOnPhone = meta.story({ ...Look.input, args: { onPhone: true }, globals: onPhone })

/** From another computer, or from a USB stick. */
export const FromFile = meta.story({
  play: async (context) => {
    const sheet = await chooseFile(context, 'moneta-20260630-081200-manual.db')
    await sheet.findByRole('button', { name: 'Restore this backup' })
  },
})

export const WrongFile = meta.story({
  play: async (context) => {
    const sheet = await chooseFile(context, 'holiday.db')
    await sheet.findByText(/^This file is not a Moneta backup/)
  },
})

export const Delete = meta.story({
  args: { backups: backups.filter((b) => b.reason !== 'auto' || b.at > '2026-11-26') },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /Made by you/ }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Backup' }))
    await userEvent.click(sheet.getByRole('button', { name: 'Delete' }))
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }))
    await screen.findByText('The backup was deleted.')
    await waitFor(() => expect(canvas.queryByRole('button', { name: /Made by you/ })).not.toBeInTheDocument())
  },
})

export const Refused = meta.story({
  args: { refuse: 'There is not enough space for a backup. Free some space or choose another folder.' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Make a backup now' }))
    await screen.findByText(/^There is not enough space/)
  },
})

export const Loading = meta.story({ args: { loading: true } })
export const Failed = meta.story({ args: { error: 'Moneta cannot read the list of backups. Try again.' } })

export const InLatvian = meta.story({ args: { folder: folders[3] }, globals: { language: 'lv' } })
export const InLatvianOnPhone = meta.story({ args: { onPhone: true }, globals: { ...onPhone, language: 'lv' } })
export const InRussian = meta.story({ args: { folder: { ...folders[1], missing: true } }, globals: { language: 'ru' } })
export const InRussianOnPhone = meta.story({ args: { onPhone: true }, globals: { ...onPhone, language: 'ru' } })
