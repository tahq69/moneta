import { expect, fn, screen, waitFor } from 'storybook/test'

import { newPacks, packsWithoutCategory } from '#.storybook/fakeRules'
import { categories, category } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { SetupWizard } from '@/pages/SetupWizard'

const answers = {
  householdName: 'Our home',
  me: { name: 'Anna', username: 'anna', password: 'a good password' },
  people: [
    { id: 2, name: 'Jānis', username: 'janis', active: true, password: 'another password' },
    { id: 3, name: 'Mia', password: '' },
  ],
  banks: ['Swedbank', 'Revolut'],
}

const meta = preview.meta({
  title: 'Pages/First-run wizard',
  component: SetupWizard,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '820px' } } },
  args: {
    answers,
    packs: newPacks,
    categories,
    onFinish: fn(() => new Promise((resolve) => setTimeout(resolve, 300))),
    onRestore: fn(() => new Promise((resolve) => setTimeout(resolve, 300))),
    onOpen: fn(),
  },
})

/** Start here to walk through everything. Nothing is filled in. */
export const FromTheStart = meta.story({ args: { answers: undefined } })
export const FromTheStartOnPhone = meta.story({
  args: { answers: undefined },
  globals: { viewport: { value: 'phone' } },
})

export const NewOrRestore = meta.story({ args: { at: 'start' } })
export const Restore = meta.story({ args: { at: 'restore' } })

export const RestoreFailed = meta.story({
  args: {
    at: 'restore',
    onRestore: () =>
      Promise.reject(new Error('This file is not a Moneta backup. Choose a file whose name starts with “moneta-”.')),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.upload(canvas.getByLabelText('Backup file'), new File(['x'], 'holiday.db'))
    await userEvent.click(await canvas.findByRole('button', { name: 'Restore' }))
    await canvas.findByRole('alert')
  },
})

export const Restored = meta.story({ args: { at: 'restored' } })

export const You = meta.story({ args: { at: 'you' } })
export const YouOnPhone = meta.story({ args: { at: 'you' }, globals: { viewport: { value: 'phone' } } })

export const DifferentPasswords = meta.story({
  args: { at: 'you' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByLabelText('Repeat the password'), '!')
    await userEvent.click(canvas.getByRole('button', { name: 'Continue' }))
    await canvas.findByRole('alert')
  },
})

export const People = meta.story({ args: { at: 'people' } })
export const NobodyElse = meta.story({ args: { at: 'people', answers: { ...answers, people: [] } } })

export const Banks = meta.story({ args: { at: 'banks' } })
export const BanksOnPhone = meta.story({ args: { at: 'banks' }, globals: { viewport: { value: 'phone' } } })
export const AnotherBank = meta.story({
  args: { at: 'banks', answers: { ...answers, banks: ['Swedbank', 'Harbour Bank'] } },
})

export const Accounts = meta.story({
  args: { at: 'accounts' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Anna Swedbank Checking' }))
    await userEvent.click(canvas.getByRole('button', { name: 'Anna Revolut Card' }))
    await canvas.findByRole('button', { name: 'Remove Anna Swedbank Checking' })
  },
})
export const AccountsOnPhone = meta.story({ args: { at: 'accounts' }, globals: { viewport: { value: 'phone' } } })

/** Rules for the banks people chose, and for shops. All are ticked; a kind opens to choose one by one. */
export const StarterRules = meta.story({
  args: { at: 'rules' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: /Show the rules of “Latvian shops/ }))
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Clothing' }))
    await expect(canvas.getByRole('checkbox', { name: /^Latvian shops/ })).toBePartiallyChecked()
  },
})
export const StarterRulesOnPhone = meta.story({ args: { at: 'rules' }, globals: { viewport: { value: 'phone' } } })

/** People can start with nothing. */
export const NoRules = meta.story({
  args: { at: 'rules', answers: { ...answers, rules: {} } },
})

/** Not every rule knows where to put its payments. */
export const RuleWithoutCategory = meta.story({
  args: { at: 'rules', packs: packsWithoutCategory },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: /Show the rules of “Swedbank: fees/ }))
    await canvas.findByRole('button', { name: /^Category/ })
  },
})

export const NotFinished = meta.story({
  args: {
    at: 'rules',
    onFinish: () => Promise.reject(new Error('Your budget was not saved. Please try again.')),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Finish' }))
    await canvas.findByRole('alert')
  },
})

export const Done = meta.story({ args: { at: 'done' } })

/** The whole way, as a test. */
export const WalkThrough = meta.story({
  args: { answers: undefined },
  play: async ({ args, canvas, userEvent }) => {
    // The line with the steps may not move from page to page.
    const place = (step: number) => {
      const { x, y } = canvas.getByText(`Step ${step} of 7`).getBoundingClientRect()
      return [x, y]
    }
    const start = place(1)
    const next = async () => userEvent.click(canvas.getByRole('button', { name: 'Continue' }))
    await next()
    await expect(place(2)).toEqual(start)
    await userEvent.click(await canvas.findByRole('button', { name: /Start a new budget/ }))

    await userEvent.type(canvas.getByLabelText('Name of your household'), 'Our home')
    await userEvent.type(canvas.getByLabelText('Your name'), 'Anna')
    await userEvent.type(canvas.getByLabelText('Username'), 'anna')
    await userEvent.type(canvas.getByLabelText('Password'), 'a good password')
    await userEvent.type(canvas.getByLabelText('Repeat the password'), 'a good password')
    await next()

    await expect(place(4)).toEqual(start)
    await userEvent.click(await canvas.findByRole('button', { name: 'Add a person' }))
    await userEvent.type(await screen.findByLabelText('Name'), 'Mia')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await next()

    await userEvent.click(await canvas.findByRole('checkbox', { name: 'Swedbank' }))
    await next()

    await expect(place(6)).toEqual(start)
    await userEvent.click(await canvas.findByRole('button', { name: 'Anna Swedbank Checking' }))
    await next()

    await expect(place(7)).toEqual(start)
    await expect(await canvas.findByRole('checkbox', { name: /^Swedbank: fees/ })).toBeChecked()
    await expect(canvas.queryByRole('checkbox', { name: /^Revolut/ })).not.toBeInTheDocument()
    await userEvent.click(canvas.getByRole('checkbox', { name: /^Latvian shops/ }))
    await userEvent.click(canvas.getByRole('button', { name: 'Finish' }))
    await canvas.findByRole('heading', { name: 'Your budget is ready' })
    await expect(args.onFinish).toHaveBeenCalledWith(
      expect.objectContaining({
        householdName: 'Our home',
        people: [expect.objectContaining({ id: 2, name: 'Mia', active: false })],
        banks: ['Swedbank'],
        accounts: [expect.objectContaining({ owner: 1, bank: 'Swedbank', type: 'checking' })],
        rules: {
          'swedbank/fees': category('Bank fees'),
          'swedbank/cash': category('Cash withdrawals'),
          'loans/principal': 'debt',
          'loans/interest': 'debt',
        },
      }),
    )
  },
})
