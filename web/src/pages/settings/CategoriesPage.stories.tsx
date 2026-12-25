import { expect, screen, waitFor, within } from 'storybook/test'

import preview from '#.storybook/preview'
import { PrototypeStory } from '#.storybook/PrototypeStory'

// A prototype on invented data: everything can be pressed, and Transactions is there too.
const meta = preview.meta({
  title: 'Pages/Categories',
  component: PrototypeStory,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '900px' } } },
  args: { path: '/settings/categories' },
  play: async ({ canvas }) => {
    await canvas.findByRole('button', { name: /^Groceries/ })
  },
})

export const Default = meta.story()
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })

export const Income = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Income' }))
    await canvas.findByRole('button', { name: /^Salary/ })
    await expect(canvas.queryByRole('button', { name: /^Groceries/ })).not.toBeInTheDocument()
  },
})

/** The names of the lines, top to bottom. */
const order = (canvas: { getAllByRole: (role: 'button', options: { name: RegExp }) => HTMLElement[] }) =>
  canvas.getAllByRole('button', { name: /^Move / }).map((handle) => handle.getAttribute('aria-label')!.slice(6, -1))

/** With the keyboard: a main category goes down with the ones inside it, one inside stays inside. */
export const Reordered = meta.story({
  play: async ({ canvas, userEvent }) => {
    const move = async (name: string) => {
      const before = order(canvas)
      canvas.getByRole('button', { name: `Move “${name}”` }).focus()
      await userEvent.keyboard(' ')
      await screen.findByText(new RegExp(`“${name}” is taken`))
      await userEvent.keyboard('{ArrowDown}')
      await screen.findByText(new RegExp(`“${name}” is now number 2`))
      await userEvent.keyboard(' ')
      await waitFor(() => expect(order(canvas)).not.toEqual(before))
    }
    await canvas.findByRole('button', { name: /^Groceries/ })
    const first = order(canvas)[0]
    await move(first)
    await expect(order(canvas).indexOf(first)).toBeGreaterThan(0)
    await move('Fuel')
  },
})

/** A tall block, a category with others inside, goes up past a short one. */
export const ReorderedUp = meta.story({
  play: async ({ canvas, userEvent }) => {
    await canvas.findByRole('button', { name: /^Groceries/ })
    const [first, second] = order(canvas)
    canvas.getByRole('button', { name: `Move “${second}”` }).focus()
    await userEvent.keyboard(' ')
    await screen.findByText(new RegExp(`“${second}” is taken`))
    await userEvent.keyboard('{ArrowUp}')
    await screen.findByText(new RegExp(`“${second}” is now number 1`))
    await userEvent.keyboard(' ')
    await waitFor(() => expect(order(canvas)[0]).toBe(second))
    await expect(order(canvas)).toContain(first)
  },
})

export const AddInside = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Add a category' }))
    const sheet = within(await screen.findByRole('dialog', { name: 'New category' }))
    await userEvent.type(sheet.getByLabelText('Name'), 'Swimming')
    await userEvent.click(sheet.getByLabelText(/^Part of/))
    await userEvent.click(await screen.findByRole('option', { name: 'Children' }))
    await sheet.findByText('Children › Swimming')
    await userEvent.click(sheet.getByRole('button', { name: 'Save' }))
    await canvas.findByRole('button', { name: /^Swimming/ })
  },
})

/** A category that is used asks where its payments go. */
export const DeleteUsed = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Fuel 3 payments/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Delete “Fuel”?' }))
    await userEvent.click(sheet.getByRole('button', { name: 'Move and delete' }))
    await sheet.findByRole('alert')
    await userEvent.click(sheet.getByLabelText(/^Move to/))
    await userEvent.click(await screen.findByRole('option', { name: 'Transport' }))
    await userEvent.click(sheet.getByRole('button', { name: 'Move and delete' }))
    await screen.findByText('“Fuel” is deleted. Its payments are now in “Transport”.')
    await waitFor(() => expect(canvas.queryByRole('button', { name: /^Fuel/ })).not.toBeInTheDocument())
    await canvas.findByRole('button', { name: 'Transport 3 payments' })
  },
})

export const NotSaved = meta.story({
  args: { refuse: 'The category was not saved. Please try again.' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Gifts/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await screen.findByText('The category was not saved. Please try again.')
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
