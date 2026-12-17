import { expect, screen, waitFor, within } from 'storybook/test'

import { packs, rules } from '#.storybook/fakeRules'
import { transactions } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { PrototypeStory } from '#.storybook/PrototypeStory'

// A prototype on invented data: everything can be pressed, and Transactions is there too.
const meta = preview.meta({
  title: 'Pages/Rules',
  component: PrototypeStory,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '900px' } } },
  args: { path: '/settings/rules' },
  play: async ({ canvas }) => {
    await canvas.findByRole('button', { name: /^Corner Shop → Groceries/ })
  },
})

const onPhone = { viewport: { value: 'phone' } }

export const Default = meta.story()
export const OnPhone = meta.story({ globals: onPhone })

/** What people chose by hand several times. The new rule has it all, and shows what would change before it is saved. */
export const MakeSuggestedRule = meta.story({
  play: async ({ canvas, userEvent }) => {
    await canvas.findByRole('heading', { name: 'Moneta can do this for you' })
    await userEvent.click(canvas.getByRole('button', { name: 'Make the rule : “Garden Café”' }))
    await canvas.findByRole('heading', { name: 'New rule' })
    await expect(canvas.getAllByText('Garden Café', { exact: false })[0]).toBeVisible()
  },
})

/** No means no: it is not asked again, unless it was a slip. */
export const DismissSuggestion = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'No : “Garden Café”' }))
    await waitFor(() => expect(canvas.queryByRole('button', { name: 'No : “Garden Café”' })).not.toBeInTheDocument())
    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await canvas.findByRole('button', { name: 'No : “Garden Café”' })
  },
})

/** The order decides, so it can be changed: with the handle, or with the arrow keys while it has the focus. */
export const ChangeOrder = meta.story({
  play: async ({ canvas, userEvent }) => {
    const order = () => canvas.getAllByRole('button', { name: /^(?!Move).*→|^Rent/ }).map((row) => row.textContent)
    const handle = await canvas.findByRole('button', { name: 'Move “Fuel Stop → Fuel”' })
    handle.focus()
    await userEvent.keyboard(' ')
    await screen.findByText(/is taken. It is number 2 of 16/)
    await userEvent.keyboard('{ArrowUp}')
    await screen.findByText(/is now number 1 of 16/)
    await userEvent.keyboard(' ')
    await waitFor(() => expect(order()[0]).toMatch(/^Fuel Stop/))
  },
})

export const Search = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(await canvas.findByRole('searchbox'), 'grocer')
    await waitFor(() => expect(canvas.queryByRole('button', { name: /^Fuel Stop/ })).not.toBeInTheDocument())
    await expect(canvas.getByRole('button', { name: /^maxima, rimi \+5 → Groceries/ })).toBeVisible()
    await canvas.findByText('To change the order, show all rules.')
  },
})

export const NotUsed = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Not used' }))
    await waitFor(() => expect(canvas.queryByRole('button', { name: /^Corner Shop/ })).not.toBeInTheDocument())
  },
})

/** One rule with everything that can be done with it. Its payments are one press away. */
export const OpenRule = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Corner Shop → Groceries/ }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Rule' }))
    await userEvent.click(sheet.getByRole('button', { name: 'See its payments' }))
    await canvas.findByText(/^8 payments ·/)
  },
})

/** A rule that is deleted asks what happens to its payments. */
export const DeleteRule = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Quick Net → Internet/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    const dialog = within(await screen.findByRole('alertdialog'))
    await userEvent.click(dialog.getByRole('button', { name: 'Delete, clear categories' }))
    await screen.findByText('“Quick Net → Internet” is deleted.')
    await waitFor(() => expect(canvas.queryByRole('button', { name: /^Quick Net/ })).not.toBeInTheDocument())
    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await canvas.findByRole('button', { name: /^Quick Net → Internet 2 payments/ })
  },
})

/** Ready-made rules can be added long after the first run, all or one by one. */
export const AddReadyMade = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Have a look' }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Ready-made rules' }))
    await userEvent.click(sheet.getByRole('checkbox', { name: /› Phone$/ }))
    await userEvent.click(sheet.getByRole('button', { name: 'Add 3 rules' }))
    await screen.findByText('3 rules added.')
    await canvas.findByRole('button', { name: /^circle k, neste/ })
  },
})
export const AddReadyMadeOnPhone = meta.story({
  globals: onPhone,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Have a look' }))
    await screen.findByRole('dialog', { name: 'Ready-made rules' })
  },
})

/** Running all rules again shows first what that changes. */
export const ApplyAll = meta.story({
  args: {
    transactions: transactions.map((x) => (x.who === 'Corner Shop' ? { ...x, category: undefined, by: undefined } : x)),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Apply all rules' }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Apply all rules' }))
    await userEvent.click(await sheet.findByRole('button', { name: /^Corner Shop → Groceries 8 payments/ }))
    await userEvent.click(sheet.getByRole('button', { name: 'Change 8 payments' }))
    await screen.findByText('8 payments changed.')
  },
})
export const NothingToApply = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Apply all rules' }))
    await screen.findByText('Everything is in order')
  },
})

export const Empty = meta.story({
  args: { rules: [], packs: packs.map((pack) => ({ ...pack, news: false })) },
  play: async ({ canvas }) => {
    await canvas.findByText('No rules yet')
  },
})

export const OnlyOne = meta.story({ args: { rules: rules.slice(0, 1) } })

export const NotSaved = meta.story({
  args: { refuse: 'The rule was not saved. Please try again.' },
  play: async ({ canvas, userEvent }) => {
    const on = await canvas.findByRole('switch', { name: 'Use “Corner Shop → Groceries”' })
    await userEvent.click(on)
    await screen.findByText('The rule was not saved. Please try again.')
    await waitFor(() => expect(on).toBeChecked())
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

const inLanguage = (language: string) => ({
  globals: { language },
  play: async ({ canvas }: { canvas: ReturnType<typeof within> }) => {
    await canvas.findByRole('button', { name: /^Corner Shop/ })
  },
})
export const InLatvian = meta.story(inLanguage('lv'))
export const InRussian = meta.story(inLanguage('ru'))

/** Rules that make transfers have no category, so they can be shown alone. */
export const Transfers = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Transfers' }))
    await expect(canvas.getAllByRole('button', { name: /^(?!Move).*→/ })).toHaveLength(2)
    await userEvent.click(canvas.getByRole('button', { name: /^To savings, car/ }))
    await screen.findByText('Are transfers, the other account is')
  },
})

/** Rules that find the payments of debts. */
export const Debts = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Debts' }))
    await canvas.findByRole('button', { name: /^Harbour Leasing → Car leasing/ })
    await waitFor(() => expect(canvas.queryByRole('button', { name: /^Corner Shop/ })).not.toBeInTheDocument())
  },
})

/** Rules that add tags: some give a category too, and some do nothing else. */
export const Tags = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'With tags' }))
    await waitFor(() => expect(canvas.queryByRole('button', { name: /^Corner Shop/ })).not.toBeInTheDocument())
    await canvas.findByRole('button', { name: /^Fuel Stop → Fuel.*Car/ })
    await userEvent.click(canvas.getByRole('button', { name: /→ Mia/ }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Rule' }))
    await sheet.findByText('Get these tags')
  },
})
export const TagsOnPhone = meta.story({
  globals: onPhone,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'With tags' }))
    await waitFor(() => expect(canvas.queryByRole('button', { name: /^Corner Shop/ })).not.toBeInTheDocument())
  },
})
