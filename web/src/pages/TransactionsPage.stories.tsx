import { expect, screen, waitFor, within } from 'storybook/test'

import { withCash } from '#.storybook/fakeCash'
import { accounts } from '#.storybook/fakeHousehold'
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
    await userEvent.click(await canvas.findByRole('button', { name: /10 payments have no category yet/ }))
    await expect(await canvas.findByText(/^10 payments ·/)).toBeVisible()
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

/** Small payments, such as the moves to savings that a bank rounds up, are out of the way. */
export const FromAnAmount = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Filters' }))
    await userEvent.type(canvas.getByLabelText('Amount from'), '50')
    await canvas.findByRole('button', { name: 'Show everything' })
    await userEvent.click(canvas.getByRole('button', { name: 'Show everything' }))
    await waitFor(() => expect(canvas.getByLabelText('Amount from')).toHaveValue(''))
    await userEvent.type(canvas.getByLabelText('Amount from'), '50')
    await canvas.findByRole('button', { name: 'Show everything' })
  },
})
export const BetweenAmounts = meta.story({
  args: { path: '/transactions?amountFrom=1000&amountTo=5000' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Filters.*€10\.00 – €50\.00/ }))
    await expect(canvas.getByLabelText('Amount to')).toHaveValue('50.00')
  },
})
export const BetweenAmountsOnPhone = meta.story({
  args: { path: '/transactions?amountFrom=1000&amountTo=5000' },
  globals: onPhone,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Filters: 2 are on' }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Filters' }))
    await expect(sheet.getByLabelText('Amount from')).toHaveValue('10.00')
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
    await userEvent.click(sheet.getByLabelText(/^Kind of payment/))
    await userEvent.click(await screen.findByRole('option', { name: 'Money in' }))
    await userEvent.click(await sheet.findByRole('button', { name: 'Show 5 payments' }))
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

/** A whole year, chosen in the list of months. */
export const WholeYear = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'November 2026' }))
    const list = within(await screen.findByRole('dialog'))
    await userEvent.click(list.getByRole('button', { name: 'All of 2026' }))
    await canvas.findByRole('button', { name: '2026' })
  },
})

export const WholeYearOnPhone = WholeYear.extend({ globals: onPhone })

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

/** Between own accounts: one line for both sides, and no sum, because nothing was spent or earned. */
export const Transfers = meta.story({
  args: { path: '/transactions?kind=transfer' },
  play: async ({ canvas }) => {
    await canvas.findByText('5 transfers between own accounts')
    await expect(canvas.queryByText(/ · €/)).not.toBeInTheDocument()
  },
})
export const TransfersOnPhone = meta.story({
  args: { path: '/transactions?kind=transfer' },
  globals: onPhone,
  play: async ({ canvas }) => {
    await canvas.findByText('5 transfers between own accounts')
  },
})

/** In a list of one account each side is what it did there. */
export const OneAccount = meta.story({
  args: { path: '/transactions?account=2' },
  play: async ({ canvas }) => {
    await canvas.findByText('+€100.00')
    await canvas.findByText('-€400.00')
  },
})

/** Several accounts: a transfer between two of them is one line, and each row says where it is. */
export const SeveralAccounts = meta.story({
  args: { path: '/transactions?account=%5B1%2C2%5D' },
  play: async ({ canvas }) => {
    await canvas.findByRole('button', { name: /^Filters.*2 accounts/ })
    await expect(canvas.queryByText('+€100.00')).not.toBeInTheDocument()
  },
})
export const SeveralAccountsOnPhone = SeveralAccounts.extend({
  globals: onPhone,
  play: async ({ canvas }) => {
    await canvas.findByRole('button', { name: 'Filters: 1 is on' })
  },
})

/** A pot without statements: Moneta adds its side of the transfers itself. */
export const AccountWithoutStatements = meta.story({
  args: { path: '/transactions?account=6' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click((await canvas.findAllByRole('button', { name: 'Swedbank Life' }))[0])
    await screen.findByText(/^Moneta added this line itself/)
  },
})

/** Moneta asks when it is not sure. Yes: both payments leave the spending and the income. */
export const IsItATransfer = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^1 payment may be a transfer/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Yes, a transfer' }))
    await screen.findByText(/^Jānis: transfer · Anna Swedbank Savings/)
    await screen.findByText('That was all of them')
    await canvas.findByText('8 payments have no category yet')
  },
})

/** The other side is found by its amount, and one press saves it. */
export const MarkAsTransfer = meta.story({
  globals: { viewport: { value: 'desktop' } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click((await canvas.findAllByRole('button', { name: 'More for “Jānis”' }))[1])
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Transfer between own accounts' }))
    await expect(await screen.findByRole('radio', { name: /^Anna Swedbank Savings/ })).toBeChecked()
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await canvas.findByText('8 payments have no category yet')
    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await canvas.findByText('10 payments have no category yet')
  },
})

export const NotATransfer = meta.story({
  args: { path: '/transactions?kind=transfer' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Revolut' }))
    await userEvent.click(await screen.findByRole('button', { name: 'It is not a transfer' }))
    await screen.findByText('Revolut: no longer a transfer.')
    await canvas.findByText('4 transfers between own accounts')
  },
})

/** The debt stands in the place of the category. */
export const Debts = meta.story({
  args: { path: '/transactions?kind=debt' },
  play: async ({ canvas }) => {
    await expect((await canvas.findAllByText('Car leasing'))[0]).toBeVisible()
    await expect(canvas.queryByRole('button', { name: 'Corner Shop' })).not.toBeInTheDocument()
  },
})
export const DebtsOnPhone = meta.story({
  args: { path: '/transactions?kind=debt' },
  globals: onPhone,
  play: async ({ canvas }) => {
    await expect((await canvas.findAllByText('Car leasing'))[0]).toBeVisible()
  },
})

/** Debts are a part of the spending: pressing that part shows their payments. */
export const DebtsInTheMonth = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Debts €/ }))
    await waitFor(() => expect(canvas.queryByRole('button', { name: 'Corner Shop' })).not.toBeInTheDocument())
    await canvas.findByRole('button', { name: 'Harbour Leasing' })
  },
})

/** A payment that no rule found. */
export const PaymentOfADebt = meta.story({
  globals: { viewport: { value: 'desktop' } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'More for “Quick Loan Ltd”' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Payment of a debt' }))
    await userEvent.click(await screen.findByLabelText('Debt'))
    await userEvent.click(await screen.findByRole('option', { name: 'Kitchen' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await canvas.findByText('9 payments have no category yet')
    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await canvas.findByText('10 payments have no category yet')
  },
})

export const NotADebt = meta.story({
  args: { path: '/transactions?kind=debt' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Harbour Leasing' }))
    await userEvent.click(await screen.findByRole('button', { name: 'It does not pay a debt' }))
    await screen.findByText('Harbour Leasing: no longer a payment of a debt.')
    await waitFor(() => expect(canvas.queryByRole('button', { name: 'Harbour Leasing' })).not.toBeInTheDocument())
  },
})

/** The phone bill comes every month: Moneta sees how often, and finds the others. */
export const MarkAsRecurring = meta.story({
  globals: { viewport: { value: 'desktop' } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'More for “Northern Mobile”' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Recurring payment' }))
    await screen.findByText(/^Moneta found 6 more payments like it/)
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('Northern Mobile: 7 payments.')
  },
})

export const NotRecurring = meta.story({
  globals: { viewport: { value: 'desktop' } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'More for “Quick Net”' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'It is not recurring' }))
    await screen.findByText('Quick Net: no longer recurring.')
  },
})

/** From the page of a recurring payment: all of its payments, also older ones. */
export const PaymentsOfARecurringOne = meta.story({
  args: { path: '/transactions?series=4&month=all' },
  play: async ({ canvas }) => {
    await canvas.findByText('Payments of “Internet”')
  },
})

/** Everything with one tag, in its light. What it cost altogether is one press away. */
export const OneTag = meta.story({
  args: { path: '/transactions?tag=2&month=all' },
  play: async ({ canvas, userEvent }) => {
    await canvas.findByText('With the tag “Car”')
    await userEvent.click(await canvas.findByRole('button', { name: 'See what it cost' }))
    await canvas.findByRole('heading', { name: 'Car' })
  },
})
export const OneTagOnPhone = meta.story({
  args: { path: '/transactions?tag=2&month=all' },
  globals: onPhone,
  play: async ({ canvas }) => {
    await canvas.findByText('With the tag “Car”')
  },
})

/** A tag for several payments at once. The message can take it back. */
export const TagSeveral = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Choose several' }))
    const bar = within(await canvas.findByRole('region', { name: 'Several payments' }))
    await expect(bar.getByRole('button', { name: 'Tags' })).toBeDisabled()
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Old Town Bistro' }))
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Cinema Riverside' }))
    await bar.findByText('2 payments chosen')
    await userEvent.click(bar.getByRole('button', { name: 'Tags' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Christmas' }))
    await screen.findByText('“Christmas” added to 2 payments.')
    await waitFor(() => expect(canvas.getAllByText('Christmas')).toHaveLength(2))
    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(canvas.queryByText('Christmas')).not.toBeInTheDocument())
  },
})
export const TagSeveralOnPhone = meta.story({
  globals: onPhone,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Choose several' }))
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Old Town Bistro' }))
    await canvas.findByText('1 payment chosen')
  },
})

/** One category for several payments at once. A transfer among them stays, and the message says so. */
export const CategorySeveral = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Choose several' }))
    const bar = within(await canvas.findByRole('region', { name: 'Several payments' }))
    await expect(bar.getByRole('button', { name: 'Category' })).toBeDisabled()
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Old Town Bistro' }))
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Cinema Riverside' }))
    await userEvent.click(bar.getByRole('button', { name: 'Category' }))
    await userEvent.click((await screen.findAllByRole('option', { name: 'Transport › Fuel' }))[0])
    await screen.findByText('2 payments: Transport › Fuel.')
    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }))
  },
})
export const CategorySeveralOnPhone = meta.story({
  globals: onPhone,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Choose several' }))
    await userEvent.click(canvas.getByRole('button', { name: 'Choose all here' }))
    await userEvent.click(canvas.getByRole('button', { name: 'Category' }))
    await userEvent.click((await screen.findAllByRole('option', { name: 'Transport › Fuel' }))[0])
    await screen.findByText(/payments: Transport › Fuel\. \d+ transfers? or debt payments? left as (it was|they were)\./)
  },
})

/** A trip is often a few whole days. */
export const WholeDay = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Choose several' }))
    const [first] = await canvas.findAllByRole('button', { name: 'The whole day' })
    await userEvent.click(first)
    await canvas.findByRole('button', { name: 'Not this day' })
    await userEvent.click(canvas.getByRole('button', { name: 'Choose all here' }))
    await waitFor(() => expect(canvas.queryByRole('button', { name: 'The whole day' })).not.toBeInTheDocument())
  },
})

/** One payment, from its "…". A tag that does not exist yet is made by writing its name. */
export const NewTag = meta.story({
  globals: { viewport: { value: 'desktop' } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'More for “Old Town Bistro”' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Choose tags' }))
    await userEvent.type(await screen.findByRole('combobox', { name: 'Search, or write a new one' }), 'Anniversary')
    await userEvent.click(await screen.findByRole('option', { name: 'Create “Anniversary”' }))
    await screen.findByText('“Anniversary” added to 1 payment.')
  },
})

export const TagNotSaved = meta.story({
  args: { refuse: 'The tag was not saved. Please try again.' },
  globals: { viewport: { value: 'desktop' } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'More for “Old Town Bistro”' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Choose tags' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Christmas' }))
    await screen.findByText('The tag was not saved. Please try again.')
  },
})

/** An option, once its list takes presses: a list that is still opening does not. */
async function pressable(name: string) {
  const option = await screen.findByRole('option', { name })
  await waitFor(() => expect(getComputedStyle(option).pointerEvents).not.toBe('none'))
  return option
}

/** The state gives tax back for some payments. Which, is said here or in their category. */
export const ForTheTaxRefund = meta.story({
  globals: { viewport: { value: 'desktop' } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'More for “Cinema Riverside”' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Tax refund' }))
    await userEvent.click(await screen.findByLabelText('What it counts as'))
    await userEvent.click(await pressable('Education'))
    // A list that is still fading out takes the next press.
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument())
    await userEvent.click(await screen.findByLabelText('Whom was it for?'))
    await userEvent.click(await pressable('Mia'))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('Education: counts for Mia.')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  },
})

/** What was paid in cash comes from no bank: people write it down, and it counts like the rest. */
export const PayInCash = meta.story({
  args: { transactions: withCash },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Cash payment' }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Cash payment' }))
    await userEvent.type(sheet.getByLabelText('How much?'), '7,20')
    await userEvent.type(sheet.getByLabelText('Where (optional)'), 'Bakery')
    await userEvent.click(sheet.getByRole('button', { name: 'Save' }))
    await screen.findByText('Bakery: €7.20 saved.')
    await canvas.findByRole('button', { name: 'Bakery' })
    await canvas.findByText('11 payments have no category yet')
    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(canvas.queryByRole('button', { name: 'Bakery' })).not.toBeInTheDocument())
  },
})
export const PayInCashOnPhone = meta.story({
  args: { transactions: withCash },
  globals: onPhone,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Cash payment' }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Cash payment' }))
    await userEvent.type(sheet.getByLabelText('How much?'), '7,20')
  },
})

/** The list of one wallet. A payment without a name is called by what it is. */
export const OneWallet = meta.story({
  args: { transactions: withCash, path: '/transactions?account=5' },
  play: async ({ canvas }) => {
    await canvas.findByRole('button', { name: 'Market' })
    await canvas.findByRole('button', { name: 'Paid in cash' })
    await canvas.findByText('+€20.00')
  },
})

export const ChangeACashPayment = meta.story({
  args: { transactions: withCash },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Market' }))
    await screen.findByText('Written down by hand')
    await userEvent.click(screen.getByRole('button', { name: 'Change the payment' }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Change the payment' }))
    const amount = sheet.getByLabelText('How much?')
    await userEvent.clear(amount)
    await userEvent.type(amount, '21,30')
    await userEvent.click(sheet.getByRole('button', { name: 'Save' }))
    await canvas.findByText('-€21.30')
  },
})

export const DeleteACashPayment = meta.story({
  args: { transactions: withCash },
  globals: { viewport: { value: 'desktop' } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'More for “Market”' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete the payment' }))
    await screen.findByText('Market: deleted.')
    await waitFor(() => expect(canvas.queryByRole('button', { name: 'Market' })).not.toBeInTheDocument())
    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await canvas.findByRole('button', { name: 'Market' })
  },
})

/** A withdrawal from a shared card: whose wallet it went to only people know. Then it is a transfer, and only its fee is spent. */
export const WhoseCash = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^1 cash withdrawal: whose cash is it/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Jānis Cash' }))
    await screen.findByText('Cash withdrawal: transfer · Jānis Cash')
    await screen.findByText('That was all of them')
    await waitFor(() => expect(canvas.queryByRole('button', { name: /whose cash is it/ })).not.toBeInTheDocument())
  },
})

/** What nobody wrote down is one line. A payment that is remembered later makes it smaller by itself. */
export const CountTheCash = meta.story({
  args: { transactions: withCash, path: '/transactions?account=5' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Cash payment' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Forgot what you paid for? Count the cash' }))
    await userEvent.type(await screen.findByLabelText('How much is there really?'), '55')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await canvas.findByRole('button', { name: 'Cash count' })
    await canvas.findByText('-€25.00')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    await userEvent.click(canvas.getByRole('button', { name: 'Cash payment' }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Cash payment' }))
    await userEvent.type(sheet.getByLabelText('How much?'), '10')
    await sheet.findByText(/This payment is a part of that/)
    await userEvent.type(sheet.getByLabelText('Where (optional)'), 'Kebab')
    await userEvent.click(sheet.getByRole('button', { name: 'Save' }))
    await canvas.findByText('-€15.00')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    await userEvent.click(canvas.getByRole('button', { name: 'Cash count' }))
    await screen.findByText(/^You counted €55\.00/)
  },
})

/** A family without a cash account gets one on the way. */
export const FirstCash = meta.story({
  args: { accounts: accounts.filter((a) => a.type !== 'cash') },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Cash payment' }))
    const account = within(await screen.findByRole('dialog', { name: 'New account' }))
    await account.findByText('Anna Cash')
    await userEvent.type(account.getByLabelText('Cash at the start'), '60')
    await userEvent.click(account.getByRole('button', { name: 'Save' }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Cash payment' }))
    await userEvent.type(sheet.getByLabelText('How much?'), '4')
    await sheet.findByText('Then there is €56.00 left.')
  },
})

/** More cash than expected, because nobody has said yet where a withdrawal went. Once they do, the line of the count is gone. */
export const ExplainedLater = meta.story({
  args: { path: '/transactions?account=5' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Cash payment' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Forgot what you paid for? Count the cash' }))
    await userEvent.type(await screen.findByLabelText('How much is there really?'), '130')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await canvas.findByRole('button', { name: 'Cash count' })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    await userEvent.click(canvas.getByRole('button', { name: /^1 cash withdrawal/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Jānis Cash' }))
    await canvas.findByRole('button', { name: 'Cash withdrawal' })
    await waitFor(() => expect(canvas.queryByRole('button', { name: 'Cash count' })).not.toBeInTheDocument())
  },
})
