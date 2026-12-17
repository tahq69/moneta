import { expect, fn, screen, within } from 'storybook/test'

import { tags } from '#.storybook/fakeTags'
import preview from '#.storybook/preview'
import { TagSheet } from '@/components/TagSheet'

const used = { ...tags[1], payments: 34, rules: 1 }

const meta = preview.meta({
  title: 'Blocks/TagSheet',
  component: TagSheet,
  parameters: { docs: { story: { inline: false, height: '820px' } } },
  args: {
    open: true,
    onClose: fn(),
    tags,
    tag: used,
    onSave: fn(async () => {}),
    onArchive: fn(),
    onDelete: fn(),
    onMakeRule: fn(),
    onOpenReport: fn(),
  },
})

const onPhone = { viewport: { value: 'phone' } }

export const Default = meta.story({
  play: async ({ args, userEvent }) => {
    const sheet = within(await screen.findByRole('dialog', { name: 'Tag' }))
    await userEvent.clear(sheet.getByLabelText('Name'))
    await userEvent.type(sheet.getByLabelText('Name'), 'Our car')
    await userEvent.click(sheet.getByRole('radio', { name: 'Violet' }))
    await userEvent.click(sheet.getByRole('button', { name: 'Save' }))
    await expect(args.onSave).toHaveBeenCalledWith({ name: 'Our car', color: 7 })
  },
})
export const OnPhone = meta.story({ globals: onPhone })
export const NewOne = meta.story({ args: { tag: undefined } })
export const NewOneOnPhone = meta.story({ args: { tag: undefined }, globals: onPhone })

/** Other letters or spaces do not make another tag. */
export const NameIsTaken = meta.story({
  args: { tag: undefined },
  play: async ({ args, userEvent }) => {
    const sheet = within(await screen.findByRole('dialog', { name: 'New tag' }))
    await userEvent.type(sheet.getByLabelText('Name'), 'mia ')
    await sheet.findByText('You already have “Mia”. Choose another name.')
    await userEvent.click(sheet.getByRole('button', { name: 'Save' }))
    await expect(args.onSave).not.toHaveBeenCalled()
  },
})
export const NameIsInTheArchive = meta.story({
  args: { tag: undefined },
  play: async ({ userEvent }) => {
    const sheet = within(await screen.findByRole('dialog', { name: 'New tag' }))
    await userEvent.type(sheet.getByLabelText('Name'), 'Kitchen renovation')
    await sheet.findByText(/in the archive/)
  },
})

export const Archived = meta.story({ args: { tag: { ...tags[4], payments: 4 } } })
export const NotUsed = meta.story({ args: { tag: tags[5] } })

/** Before it is gone it says what that changes. */
export const Delete = meta.story({
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    const dialog = within(await screen.findByRole('alertdialog', { name: 'Delete “Car”?' }))
    await dialog.findByText('34 payments lose the tag. The payments themselves stay. 1 rule stops adding it.')
    await userEvent.click(dialog.getByRole('button', { name: 'Delete' }))
    await expect(args.onDelete).toHaveBeenCalledWith(used)
  },
})
