import { expect, screen, waitFor } from 'storybook/test'

import { accounts, people } from '#.storybook/fakeHousehold'
import preview from '#.storybook/preview'
import { PrototypeStory } from '#.storybook/PrototypeStory'

// A prototype on invented data: everything can be pressed, and Settings → Members is there too.
const meta = preview.meta({
  title: 'Pages/Accounts',
  component: PrototypeStory,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '800px' } } },
  args: { path: '/accounts' },
  play: async ({ canvas }) => {
    await canvas.findByRole('button', { name: /Add an account/ })
  },
})

export const Default = meta.story()
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })

/** The light takes the colour of the chosen person. */
export const OnePerson = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Jānis' }))
    await expect(canvas.queryByRole('heading', { name: 'Anna' })).not.toBeInTheDocument()
    await canvas.findByText('€44.80')
  },
})

/** One person without shared accounts: nothing to choose from. */
export const LivingAlone = meta.story({ args: { people: people.slice(0, 1), accounts: accounts.slice(0, 3) } })

export const ArchivedShown = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /Archived/ }))
    await canvas.findByText('Jānis Citadele Checking')
  },
})

export const ArchiveAndUndo = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /Revolut Card/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Archive' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(canvas.getByRole('button', { name: /Revolut Card/ })).toBeVisible())
  },
})

export const AddFirst = meta.story({
  args: { accounts: [] },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Add an account' }))
    await screen.findByRole('dialog', { name: 'New account' })
  },
})

export const Empty = meta.story({ args: { accounts: [] } })
export const EmptyOnPhone = meta.story({ args: { accounts: [] }, globals: { viewport: { value: 'phone' } } })

export const NotSaved = meta.story({
  args: { refuse: 'The account was not saved. Please try again.' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /Swedbank Checking/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await screen.findByText('The account was not saved. Please try again.')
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

/** A text that stands for the wrong account can be taken away, and the sheet stays open. */
export const ForgetName = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Swedbank Savings ·\scar/ }))
    const name = 'Remove “To savings, car”'
    await userEvent.click(await screen.findByRole('button', { name }))
    await waitFor(() => expect(screen.queryByRole('button', { name })).not.toBeInTheDocument())
    await screen.findByText('Moneta knows it by')
  },
})

/** Cash is an account too. From here people write down what they paid, and count what is there. */
export const Cash = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Cash/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Count the cash' }))
    await userEvent.type(await screen.findByLabelText('How much is there really?'), '62,50')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('Jānis Cash: €62.50 counted.')
    await waitFor(() => expect(canvas.getByRole('button', { name: /^Cash/ })).toHaveTextContent('€62.50'))
  },
})
export const CashOnPhone = meta.story({
  globals: { viewport: { value: 'phone' } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Cash/ }))
    await screen.findByRole('button', { name: 'Count the cash' })
  },
})
