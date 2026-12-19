import { expect, screen, waitFor, within } from 'storybook/test'

import preview from '#.storybook/preview'
import { PrototypeStory } from '#.storybook/PrototypeStory'

// A prototype on invented data: everything can be pressed, and Transactions, Rules and Reports are there too.
const meta = preview.meta({
  title: 'Pages/Tags',
  component: PrototypeStory,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '900px' } } },
  args: { path: '/settings/tags' },
  play: async ({ canvas }) => {
    await canvas.findByRole('button', { name: /^Vacation 2026/ })
  },
})

const onPhone = { viewport: { value: 'phone' } }

export const Default = meta.story()
export const OnPhone = meta.story({ globals: onPhone })

export const NewOne = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'New tag' }))
    const sheet = within(await screen.findByRole('dialog', { name: 'New tag' }))
    await userEvent.type(sheet.getByLabelText('Name'), 'Dog')
    await userEvent.click(sheet.getByRole('button', { name: 'Save' }))
    await screen.findByText('“Dog” is saved.')
    await canvas.findByRole('button', { name: 'Dog Not used yet' })
  },
})

/** An archived one is not offered any more, but what it cost can still be seen. */
export const ArchiveAndUndo = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Vacation 2026/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Archive' }))
    await screen.findByText('“Vacation 2026” is archived.')
    // The sheet that is still closing hides the page.
    const archive = within(await canvas.findByRole('region', { name: 'Archive' }))
    await archive.findByRole('button', { name: /^Vacation 2026/ })
    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(archive.queryByRole('button', { name: /^Vacation 2026/ })).not.toBeInTheDocument())
  },
})

/** Payments and rules lose it; "Undo" gives it back to all of them. */
export const DeleteAndUndo = meta.story({
  play: async ({ canvas, userEvent }) => {
    const { textContent } = await canvas.findByRole('button', { name: /^Car/ })
    await userEvent.click(canvas.getByRole('button', { name: /^Car/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    const dialog = within(await screen.findByRole('alertdialog', { name: 'Delete “Car”?' }))
    await dialog.findByText(/1 rule stops adding it\./)
    await userEvent.click(dialog.getByRole('button', { name: 'Delete' }))
    await screen.findByText('“Car” is deleted.')
    await waitFor(() => expect(canvas.queryByRole('button', { name: /^Car/ })).not.toBeInTheDocument())
    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await expect(await canvas.findByRole('button', { name: /^Car/ })).toHaveTextContent(textContent!)
  },
})

/** The page of rules opens, and the tag is chosen already. */
export const LetARuleAddIt = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Garden/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Let a rule add it' }))
    await canvas.findByRole('heading', { name: 'New rule' })
    await canvas.findByRole('button', { name: 'Remove “Garden”' })
  },
})

export const Empty = meta.story({
  args: { tags: [] },
  play: async ({ canvas }) => {
    await canvas.findByText('No tags yet')
  },
})
export const EmptyOnPhone = Empty.extend({ globals: onPhone })

export const NotSaved = meta.story({
  args: { refuse: 'The tag was not saved. Please try again.' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Garden/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await screen.findByText('The tag was not saved. Please try again.')
  },
})

export const Loading = meta.story({
  args: { loading: true },
  play: async ({ canvas }) => {
    await canvas.findByRole('status', { name: 'Loading…' })
  },
})
export const NotLoaded = meta.story({
  args: { error: 'Cannot reach Moneta. Start it again from the Start menu, then try again.' },
  play: async ({ canvas }) => {
    await canvas.findByRole('alert')
  },
})
