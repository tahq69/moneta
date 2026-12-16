import { expect, screen, waitFor, within } from 'storybook/test'

import { category, many, overspent, sorted } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { PrototypeStory } from '#.storybook/PrototypeStory'

// A prototype on invented data: everything can be pressed, and Settings → Categories is there too.
const meta = preview.meta({
  title: 'Pages/Transactions',
  component: PrototypeStory,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '900px' } } },
  args: { path: '/transactions' },
  play: async ({ canvas }) => {
    await canvas.findByRole('button', { name: 'Parkside Flats' })
  },
})

const onPhone = { viewport: { value: 'phone' } }

export const Default = meta.story()
export const OnPhone = meta.story({ globals: onPhone })

/** Most days start here: the new payments without a category. */
export const WithoutCategory = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /8 payments have no category yet/ }))
    await expect(await canvas.findByText(/^8 payments ·/)).toBeVisible()
    await expect(canvas.queryByRole('button', { name: 'Parkside Flats' })).not.toBeInTheDocument()
  },
})
export const WithoutCategoryOnPhone = meta.story({
  args: { path: '/transactions?category=none' },
  globals: onPhone,
  play: async ({ canvas }) => {
    await canvas.findByRole('button', { name: 'Laura' })
  },
})

/** Two presses per payment: choosing a category saves it, and the message can take it back. */
export const ChooseAndUndo = meta.story({
  args: { path: '/transactions?category=none' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /category of “Old Town Bistro”/ }))
    await userEvent.type(await screen.findByRole('combobox', { name: 'Search categories' }), 'restaur')
    await userEvent.click(await screen.findByRole('option', { name: 'Cafes and restaurants' }))
    await screen.findByText('Old Town Bistro: Cafes and restaurants')
    await canvas.findByRole('button', { name: 'Laura' })
    await waitFor(() => expect(canvas.queryByRole('button', { name: 'Old Town Bistro' })).not.toBeInTheDocument())
    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await canvas.findByRole('button', { name: 'Old Town Bistro' })
  },
})

/** Another category for a payment that has one is the same. */
export const ChangeCategory = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /category of “Cinema Riverside”/ }))
    await userEvent.click((await screen.findAllByRole('option', { name: 'Gifts' }))[0])
    await screen.findByText('Cinema Riverside: Gifts')
    await screen.findByRole('button', { name: 'Undo' })
    await canvas.findByRole('button', { name: /^Gifts.*“Cinema Riverside”/ })
  },
})

/** A rule is made only when people ask for it, in the "…" of a payment. The page is in Pages/Rule. */
export const MakeRule = meta.story({
  globals: { viewport: { value: 'desktop' } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'More for “Old Town Bistro”' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Make a rule from it' }))
    await canvas.findByRole('heading', { name: 'New rule' })
    await canvas.findByRole('button', { name: 'Bistro' })
  },
})
/** Phones have no room for the "…": the payment itself has the same actions. */
export const MakeRuleOnPhone = meta.story({
  globals: onPhone,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Old Town Bistro' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Make a rule from it' }))
    await canvas.findByRole('heading', { name: 'New rule' })
  },
})

/** What else can be done with a payment. Where the list is narrow, it is only in the payment itself. */
export const MoreActions = meta.story({
  globals: { viewport: { value: 'desktop' } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'More for “Cinema Riverside”' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Let the rules decide' }))
    await screen.findByText(/^Cinema Riverside: no rule fits/)
  },
})

/** From a payment to the rule that chose its category. */
export const OpenItsRule = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Quick Net' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Open the rule' }))
    await canvas.findByRole('heading', { name: 'Change the rule' })
  },
})

/** Everything that one rule sorted; its page links here. */
export const OfOneRule = meta.story({
  args: { path: '/transactions?month=all&rule=4' },
  play: async ({ canvas }) => {
    await canvas.findByText(/^Chosen by the rule “Harbour Energy, Blue Water → Utilities”/)
    await canvas.findByText(/3 payments ·/)
  },
})

/** On phones the list of categories covers the page and says what it is for. */
export const ChooseOnPhone = meta.story({
  args: { path: '/transactions?category=none' },
  globals: onPhone,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /category of “Laura”/ }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Choose a category' }))
    await sheet.findByText('Laura · €35.00')
    await userEvent.click((await sheet.findAllByRole('option', { name: 'Other income' }))[0])
    await screen.findByText('Laura: Other income')
    await canvas.findByRole('button', { name: 'Old Town Bistro' })
    await waitFor(() => expect(canvas.queryByRole('button', { name: 'Laura' })).not.toBeInTheDocument())
  },
})

/** The light takes the colour of the category, and the list shows only that. */
export const OneCategory = meta.story({
  play: async ({ canvas, userEvent }) => {
    const summary = within(await canvas.findByRole('region', { name: 'Where the money went' }))
    await userEvent.click(summary.getByRole('button', { name: /^Housing/ }))
    await canvas.findByText(/^3 payments ·/)
    await userEvent.click(await summary.findByRole('button', { name: /^Utilities/ }))
    await canvas.findByText(/^2 payments ·/)
  },
})
export const OneCategoryOnPhone = meta.story({
  args: { path: `/transactions?category=${category('Housing')}` },
  globals: onPhone,
})

/** What is too small for the ring waits behind "Everything else". */
export const EverythingElse = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Everything else/ }))
    await canvas.findByRole('button', { name: /^Entertainment €/ })
  },
})

export const Search = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(await canvas.findByRole('searchbox'), 'fuel stop')
    await canvas.findByText(/^2 payments ·/)
    await userEvent.click(canvas.getByRole('button', { name: 'Show everything' }))
    await expect(await canvas.findByRole('button', { name: 'Parkside Flats' })).toBeVisible()
    await expect(canvas.getByRole('searchbox')).toHaveValue('')
  },
})

/** Nothing in this month: maybe in another one. */
export const NothingFound = meta.story({
  args: { path: '/transactions?search=tyres' },
  play: async ({ canvas, userEvent }) => {
    await canvas.findByText('Nothing found')
    await userEvent.click(canvas.getByRole('button', { name: 'Look in all months' }))
    await canvas.findByRole('button', { name: 'Good Garage' })
  },
})

export const FiltersOnPhone = meta.story({
  globals: onPhone,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Filters' }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Filters' }))
    await userEvent.click(sheet.getByLabelText(/^In or out/))
    await userEvent.click(await screen.findByRole('option', { name: 'Money in' }))
    await userEvent.click(await sheet.findByRole('button', { name: 'Show 4 payments' }))
    await canvas.findByRole('button', { name: 'Filters: 1 is on' })
  },
})

export const AnotherMonth = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Earlier month' }))
    await canvas.findByRole('button', { name: 'Good Garage' })
    await expect(canvas.getByRole('button', { name: 'October 2026' })).toBeVisible()
  },
})

export const AllMonths = meta.story({
  args: { path: '/transactions?month=all' },
  play: async ({ canvas }) => {
    await canvas.findByRole('button', { name: 'Good Garage' })
    await expect(canvas.getByRole('button', { name: 'All months' })).toBeVisible()
  },
})

export const OpenPayment = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Cinema Riverside' }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Payment' }))
    const note = sheet.getByLabelText(/^Note/)
    await userEvent.clear(note)
    await userEvent.type(note, 'Four tickets')
    await userEvent.click(sheet.getByRole('button', { name: 'Save' }))
    await canvas.findByText('Four tickets')
  },
})

/** Good news gets a page of its own. */
export const AllSorted = meta.story({
  args: { path: '/transactions?category=none', transactions: sorted },
  play: async ({ canvas }) => {
    await canvas.findByText('Every payment has a category')
  },
})

/** The ring is closed: nothing is left. */
export const Overspent = meta.story({ args: { transactions: overspent } })

/** They come a hundred at a time. */
export const ManyPayments = meta.story({
  args: { transactions: many },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Show 100 more' }))
    await userEvent.click(await canvas.findByRole('button', { name: 'Show 40 more' }))
    await waitFor(() => expect(canvas.queryByRole('button', { name: /^Show .* more$/ })).not.toBeInTheDocument())
  },
})

export const Empty = meta.story({
  args: { transactions: [] },
  play: async ({ canvas }) => {
    await canvas.findByRole('button', { name: 'Import a statement' })
  },
})
export const EmptyOnPhone = meta.story({
  args: { transactions: [] },
  globals: onPhone,
  play: async ({ canvas }) => {
    await canvas.findByRole('button', { name: 'Import a statement' })
  },
})

export const NotSaved = meta.story({
  args: { refuse: 'The category was not saved. Please try again.' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /category of “Cinema Riverside”/ }))
    await userEvent.click((await screen.findAllByRole('option', { name: 'Gifts' }))[0])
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

const inLanguage = (language: string) => ({
  globals: { language },
  play: async ({ canvas }: { canvas: ReturnType<typeof within> }) => {
    await canvas.findByRole('button', { name: 'Parkside Flats' })
  },
})
export const InLatvian = meta.story(inLanguage('lv'))
export const InRussian = meta.story(inLanguage('ru'))
