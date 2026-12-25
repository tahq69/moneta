import { expect, screen, waitFor, within } from 'storybook/test'

import { category, transactions } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { PrototypeStory } from '#.storybook/PrototypeStory'

const idOf = (who: string) => transactions.find((x) => x.who === who)!.id
const from = (who: string, to: string) =>
  `/rules/new?payment=${idOf(who)}&category=${category(to)}` as const

// A prototype on invented data: the rules really find payments, and everything can be pressed.
const meta = preview.meta({
  title: 'Pages/Rule',
  component: PrototypeStory,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '900px' } } },
  args: { path: from('Old Town Bistro', 'Cafes and restaurants') },
})

const onPhone = { viewport: { value: 'phone' } }

/** "Make a rule from it": the words of the payment are there to press, and the panel shows what the rule changes. */
export const FromPayment = meta.story({
  play: async ({ canvas }) => {
    await canvas.findByText('2 payments will go to “Cafes and restaurants”')
    await expect(canvas.getByRole('button', { name: 'Bistro' })).toHaveAttribute('aria-pressed', 'true')
  },
})

/** On phones it takes two steps: the rule, then what it changes. */
export const FromPaymentOnPhone = meta.story({
  globals: onPhone,
  play: async ({ canvas }) => {
    await canvas.findByRole('heading', { name: 'New rule' })
  },
})
export const CheckOnPhone = meta.story({
  globals: onPhone,
  play: async ({ canvas, userEvent }) => {
    await canvas.findByRole('heading', { name: 'New rule' })
    await userEvent.click(canvas.getByRole('button', { name: 'Continue' }))
    await canvas.findByRole('heading', { name: '2 payments will go to “Cafes and restaurants”' })
  },
})

/** Back on the list, the message says how much changed and can take it all back. */
export const Create = meta.story({
  play: async ({ canvas, userEvent }) => {
    await canvas.findByText('2 payments will go to “Cafes and restaurants”')
    await userEvent.click(canvas.getByRole('button', { name: 'Create the rule' }))
    await screen.findByText('The rule is ready. 2 payments changed.')
    await userEvent.click(await canvas.findByRole('button', { name: 'Old Town Bistro' }))
    await screen.findByText(/Chosen by the rule “Old Town Bistro → Cafes and restaurants”/)
  },
})

/** The category was chosen here, but a rule is not worth it. */
export const OnlyThisPayment = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Only this payment' }))
    await screen.findByText('Old Town Bistro: Cafes and restaurants')
    await userEvent.click(await canvas.findByRole('button', { name: 'Old Town Bistro' }))
    await screen.findByText('Chosen by hand.')
  },
})

/** Pressed words that stand together are looked for together. With none there is nothing to look for. */
export const OtherWords = meta.story({
  play: async ({ canvas, userEvent }) => {
    await canvas.findByText('2 payments will go to “Cafes and restaurants”')
    for (const word of ['Old', 'Town', 'Bistro']) await userEvent.click(canvas.getByRole('button', { name: word }))
    await canvas.findByText('What should Moneta look for?')
    await userEvent.click(canvas.getByRole('button', { name: 'Create the rule' }))
    await canvas.findByRole('alert')
    await userEvent.click(canvas.getByRole('button', { name: 'payment' }))
    await canvas.findByText(/^\d+ payments will go to/)
  },
})

/** Payments that were chosen by hand stay, until people want something else. */
export const ChosenByHand = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Chosen by hand 1' }))
    await userEvent.click(await canvas.findByRole('switch', { name: 'Change these too' }))
    await canvas.findByText('3 payments will go to “Cafes and restaurants”')
  },
})

/** A payment can be left as it is. */
export const LeaveOut = meta.story({
  play: async ({ canvas, userEvent }) => {
    const [, second] = await canvas.findAllByRole('checkbox')
    await userEvent.click(second)
    await canvas.findByText('1 payment will go to “Cafes and restaurants”')
    await canvas.findByText('1 payment stays as it is')
  },
})

/** Rules from Settings start without a payment. One that comes first can be overruled. */
export const NewRule = meta.story({
  args: { path: '/rules/new' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(await canvas.findByRole('textbox', { name: 'Words' }), 'corner')
    await userEvent.click(canvas.getByRole('button', { name: /^Category/ }))
    await userEvent.click((await screen.findAllByRole('option', { name: 'Home and household' }))[0])
    await canvas.findByText('No payment changes now')
    await userEvent.click(await canvas.findByRole('switch', { name: 'Put this rule first' }))
    await canvas.findByText('8 payments will go to “Home and household”')
  },
})
export const NewRuleOnPhone = meta.story({
  args: { path: '/rules/new' },
  globals: onPhone,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Continue' }))
    await canvas.findByRole('alert')
  },
})

/** Every kind of condition. All lines must fit. */
export const EveryCondition = meta.story({
  args: { path: '/rules/new' },
  play: async ({ canvas, userEvent }) => {
    const words = await canvas.findByRole('textbox', { name: 'Words' })
    await userEvent.type(words, 'card payment{Enter}ticket')
    for (const kind of ['In or out', 'Account', 'Amount']) {
      await userEvent.click(canvas.getByRole('button', { name: kind }))
    }
    await userEvent.click(canvas.getByRole('combobox', { name: /^Amount/ }))
    await userEvent.click(await screen.findByRole('option', { name: 'between' }))
    await userEvent.type(await canvas.findByRole('textbox', { name: 'From' }), '20')
    const to = canvas.getByRole('textbox', { name: 'To' })
    await userEvent.clear(to)
    await userEvent.type(to, '40')
    await canvas.findByText(/^\d+ payments? fits?$|^No payment changes now$/)
  },
})

/** What the rule sorted before and no longer fits shows too. */
export const ChangeRule = meta.story({
  args: { path: '/rules/4' },
  play: async ({ canvas, userEvent }) => {
    await canvas.findByRole('heading', { name: 'Change the rule' })
    await userEvent.click(canvas.getByRole('button', { name: 'Remove “Blue Water”' }))
    await canvas.findByText('1 payment no longer fits')
    await canvas.findByRole('button', { name: 'No longer fit 1' })
  },
})
/** More changes than the title says: what no longer fits changes too. */
export const ChangedInAll = meta.story({
  args: { path: '/rules/4' },
  play: async ({ canvas, userEvent }) => {
    await canvas.findByRole('heading', { name: 'Change the rule' })
    await userEvent.click(canvas.getByRole('button', { name: 'Remove “Blue Water”' }))
    await userEvent.click(canvas.getByLabelText(/^Category/))
    await userEvent.click((await screen.findAllByRole('option', { name: /Cafes and restaurants$/ }))[0])
    await canvas.findByText(/^\d+ payments? change(s)? in all\.$/)
  },
})

export const ChangeRuleOnPhone = meta.story({
  args: { path: '/rules/6' },
  globals: onPhone,
  play: async ({ canvas }) => {
    await canvas.findByRole('heading', { name: 'Change the rule' })
  },
})

/** The rule waits for its first payment. */
export const NothingFits = meta.story({
  args: { path: '/rules/new' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(await canvas.findByRole('textbox', { name: 'Words' }), 'sailing club')
    await canvas.findByText('No payment fits yet')
  },
})

export const NotSaved = meta.story({
  args: { refuse: 'The rule was not saved. Please try again.' },
  play: async ({ canvas, userEvent }) => {
    const create = await canvas.findByRole('button', { name: 'Create the rule' })
    await waitFor(() => expect(create).toBeEnabled())
    await userEvent.click(create)
    await waitFor(() => expect(canvas.getByRole('alert')).toHaveTextContent('The rule was not saved.'))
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
    await canvas.findByRole('button', { name: 'Bistro' })
    await canvas.findAllByRole('checkbox')
  },
})
export const InLatvian = meta.story(inLanguage('lv'))
export const InRussian = meta.story(inLanguage('ru'))

/** From a transfer: the rule looks at what it was for, and only in this account. */
export const Transfer = meta.story({
  args: { path: '/rules/new?payment=203&transfer=7' },
  play: async ({ canvas, userEvent }) => {
    await expect(await canvas.findByRole('radio', { name: 'Mark as transfers' })).toBeChecked()
    await canvas.findByText('No payment changes now')
    await canvas.findByText('Other side: Anna, 8 Nov 2026')
    await userEvent.click(canvas.getByRole('button', { name: 'Create the rule' }))
    await screen.findByText(/^The rule is ready/)
  },
})
export const TransferOnPhone = meta.story({ args: { path: '/rules/new?payment=203&transfer=7' }, globals: onPhone })

/** A payment that got a category is a transfer after all. */
export const BecomesTransfer = meta.story({
  args: { path: '/rules/new?payment=4' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('radio', { name: 'Mark as transfers' }))
    await userEvent.click(canvas.getByRole('button', { name: 'Create the rule' }))
    await canvas.findByText('Choose the account on the other side.')
    await userEvent.click(canvas.getByLabelText(/^The account on the other side/))
    await userEvent.click(await screen.findByRole('option', { name: /holidays$/ }))
    await canvas.findByText(/^1 payment will be a transfer: Anna Swedbank Savings/)
    await userEvent.click(canvas.getByRole('button', { name: 'Only this payment' }))
    await screen.findByText(/^Jānis: transfer · Anna Swedbank Savings/)
  },
})

/** Made from a payment of a debt: the contract number tells the debt better than any name. */
export const PaysADebt = meta.story({
  args: { path: `/rules/new?payment=${idOf('Northern Credit')}&debt=2` },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('radio', { name: 'Mark as payments of a debt' })).toBeChecked()
    await expect(canvas.getByLabelText('Debt')).toHaveTextContent('Kitchen')
    // The interest comes with the same number, so the word beside it counts too.
    for (const word of ['NC-5518,', 'principal']) {
      await expect(canvas.getByRole('button', { name: word })).toHaveAttribute('aria-pressed', 'true')
    }
  },
})

/** One rule for all loans of a bank. Payments with a number that no debt has are named. */
export const DebtByItsNumber = meta.story({
  args: { path: '/rules/new' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(await canvas.findByRole('textbox', { name: 'Words' }), 'principal')
    await userEvent.click(canvas.getByRole('radio', { name: 'Mark as payments of a debt' }))
    await userEvent.click(canvas.getByLabelText('Debt'))
    await userEvent.click(await screen.findByRole('option', { name: 'Debt by its contract number' }))
    await userEvent.click(await canvas.findByRole('button', { name: 'No such debt 1' }))
    await canvas.findByText(/^No debt in Moneta has the contract number/)
  },
})
export const DebtByItsNumberOnPhone = meta.story({
  args: { path: '/rules/14' },
  globals: onPhone,
  play: async ({ canvas }) => {
    await expect(await canvas.findByLabelText('Debt')).toHaveTextContent('Debt by its contract number')
  },
})

/** From the page of a debt. */
export const FromADebt = meta.story({
  args: { path: '/rules/new?debt=1' },
  play: async ({ canvas }) => {
    await canvas.findByText('CL-20871')
    await expect(canvas.getByLabelText('Debt')).toHaveTextContent('Car leasing')
  },
})

/** A payment that comes every month: how often it seems to come is said beside the payments. */
export const Recurring = meta.story({
  args: { path: `/rules/new?payment=${idOf('Northern Mobile')}` },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('radio', { name: 'Mark as recurring' }))
    await expect(canvas.getByLabelText('Which one is it?')).toHaveTextContent('A new one')
    await expect(canvas.getByRole('textbox', { name: 'Name' })).toHaveValue('Northern Mobile')
    await canvas.findByText(/Every month/)
  },
})
export const RecurringOnPhone = meta.story({
  args: Recurring.input.args,
  globals: onPhone,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('radio', { name: 'Mark as recurring' }))
  },
})

/** Another name for one that is known. */
export const FromARecurringPayment = meta.story({
  args: { path: '/rules/new?series=4' },
  play: async ({ canvas, userEvent }) => {
    await expect(await canvas.findByLabelText('Which one is it?')).toHaveTextContent('Internet')
    await userEvent.type(canvas.getByRole('textbox', { name: 'Words' }), 'Cloud Attic')
    await canvas.findByText('5 payments will belong to “Internet”')
  },
})

/** Such a rule decides about nothing else. */
export const ChangeARecurringOne = meta.story({
  args: { path: '/rules/24' },
  play: async ({ canvas }) => {
    await canvas.findByRole('radio', { name: 'Mark as recurring' })
    await expect(canvas.queryByRole('radio', { name: 'Give a category' })).not.toBeInTheDocument()
  },
})

/** "Let a rule add it", from the page of a tag: the category of the payments stays as it is. */
export const OnlyTags = meta.story({
  args: { path: '/rules/new?tag=2' },
  play: async ({ canvas, userEvent }) => {
    await expect(await canvas.findByRole('radio', { name: 'Only add tags' })).toBeChecked()
    await userEvent.type(canvas.getByRole('textbox', { name: 'Words' }), 'old town')
    await canvas.findByText(/payments will get “Car”$/)
    await userEvent.click(canvas.getByRole('button', { name: 'Create the rule' }))
    await screen.findByText(/^The rule is ready/)
  },
})
export const OnlyTagsOnPhone = meta.story({
  args: { path: '/rules/new?tag=2' },
  globals: onPhone,
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(await canvas.findByRole('textbox', { name: 'Words' }), 'old town')
    await userEvent.click(canvas.getByRole('button', { name: 'Continue' }))
    await canvas.findByRole('heading', { name: /payments will get “Car”$/ })
  },
})

/** A category and a tag from one rule. The tag also reaches the payments that were sorted by hand. */
export const AlsoTags = meta.story({
  play: async ({ canvas, userEvent }) => {
    await canvas.findByText('2 payments will go to “Cafes and restaurants”')
    await userEvent.click(canvas.getByRole('button', { name: 'Add a tag' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Christmas' }))
    await userEvent.keyboard('{Escape}')
    await canvas.findByText(/payments will also get “Christmas”, whoever chose their category/)
  },
})

/** Without a tag it would do nothing. */
export const TagsMissing = meta.story({
  args: { path: '/rules/new' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('radio', { name: 'Only add tags' }))
    await userEvent.type(canvas.getByRole('textbox', { name: 'Words' }), 'old town')
    await userEvent.click(canvas.getByRole('button', { name: 'Create the rule' }))
    await canvas.findByText('Choose the tags these payments get.')
  },
})

export const ChangeATagRule = meta.story({
  args: { path: '/rules/16' },
  play: async ({ canvas }) => {
    await canvas.findByRole('button', { name: 'Remove “Mia”' })
  },
})
