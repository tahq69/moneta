import { expect, screen, waitFor, within } from 'storybook/test'

import { accounts } from '#.storybook/fakeHousehold'
import { files, formats } from '#.storybook/fakeStatements'
import preview from '#.storybook/preview'
import { PrototypeStory } from '#.storybook/PrototypeStory'

type Canvas = ReturnType<typeof within>
type User = {
  click: (element: Element) => Promise<void>
  type: (element: Element, text: string) => Promise<void>
  upload: (element: HTMLElement, file: File) => Promise<void>
}
type Context = { canvas: Canvas; userEvent: User }

// A prototype on invented data: choose a small CSV file of your own, or press through the stories.
// Nothing leaves the browser, and everything is forgotten with the story.
const meta = preview.meta({
  title: 'Pages/Import',
  component: PrototypeStory,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '800px' } } },
  args: { path: '/import' },
  play: async ({ canvas }) => {
    await canvas.findByRole('heading', { name: 'Add a bank statement' })
  },
})

const phone = { viewport: { value: 'phone' } }

const give = (name: keyof typeof files) => async ({ canvas, userEvent }: Context) => {
  await userEvent.upload(await canvas.findByLabelText('Bank statement'), files[name])
}
const press = async ({ canvas, userEvent }: Context, name: string | RegExp) =>
  userEvent.click(await canvas.findByRole('button', { name }))
const title = (canvas: Canvas, name: string) => canvas.findByRole('heading', { level: 2, name })

async function choose({ canvas, userEvent }: Context, field: string, option: string) {
  await userEvent.click(await canvas.findByLabelText(field))
  await userEvent.click(await screen.findByRole('option', { name: option }))
}

export const Default = meta.story()
export const OnPhone = meta.story({ globals: phone })
/** Nothing was imported yet: the glass says where to get a file. */
export const FirstTime = meta.story({ args: { batches: [] } })
export const FirstTimeOnPhone = meta.story({ args: { batches: [] }, globals: phone })

/** A file of a known bank. The number in it says which account it belongs to. */
export const Check = meta.story({
  play: async ({ canvas, userEvent }) => {
    await give('swedbank')({ canvas, userEvent })
    await title(canvas, '15 new payments')
    await canvas.findByText('The account number in the file belongs to it.')
  },
})
export const CheckOnPhone = meta.story({ globals: phone, play: Check.input.play })

/** From the file to the result. Afterwards the import is the first in the list. */
export const ImportIt = meta.story({
  play: async ({ canvas, userEvent }) => {
    await Check.input.play?.({ canvas, userEvent } as never)
    await press({ canvas, userEvent }, 'Import')
    await title(canvas, '15 payments added')
    await canvas.findByText('The balance matches your bank')
  },
})
export const ImportItOnPhone = meta.story({ globals: phone, play: ImportIt.input.play })

export const BalanceDiffers = meta.story({
  play: async ({ canvas, userEvent }) => {
    await give('gap')({ canvas, userEvent })
    await press({ canvas, userEvent }, 'Import')
    await canvas.findByText('The balance differs by €45.00')
  },
})

/** The same days twice: what is already there is not added again. */
export const AlreadyHere = meta.story({
  play: async ({ canvas, userEvent }) => {
    await give('nothingNew')({ canvas, userEvent })
    await title(canvas, 'Nothing new here')
    await expect(canvas.queryByRole('button', { name: 'Import' })).not.toBeInTheDocument()
  },
})

export const SomeLinesNotReadable = meta.story({
  play: async ({ canvas, userEvent }) => {
    await give('damaged')({ canvas, userEvent })
    await canvas.findByText('2 lines cannot be read')
    await press({ canvas, userEvent }, /Not readable/)
    await canvas.findByText('“9 nov” is not a date.')
  },
})

/** Cancelled payments are left out, and fees are shown. */
export const LeftOut = meta.story({
  play: async ({ canvas, userEvent }) => {
    await give('revolut')({ canvas, userEvent })
    await title(canvas, '4 new payments')
    await canvas.findByText(/fee €1.50/)
    await press({ canvas, userEvent }, /Left out/)
    await canvas.findByText('It says “REVERTED”.')
  },
})

/** An account is made on the way, and starts with the balance of the statement. */
export const NewAccount = meta.story({
  play: async ({ canvas, userEvent }) => {
    await give('swedbank')({ canvas, userEvent })
    await choose({ canvas, userEvent }, 'Account', 'Add an account')
    const sheet = within(await screen.findByRole('dialog', { name: 'New account' }))
    await userEvent.type(sheet.getByLabelText('Label'), 'home')
    await userEvent.click(sheet.getByRole('button', { name: 'Save' }))
    await title(canvas, '17 new payments')
    await canvas.findByText('The first statement of this account')
    await press({ canvas, userEvent }, 'Import')
    await canvas.findByText('The balance matches your bank')
  },
})

/** Nothing says where the payments belong. */
export const AccountMissing = meta.story({
  args: { accounts: accounts.slice(1) },
  play: async ({ canvas, userEvent }) => {
    await give('swedbank')({ canvas, userEvent })
    await press({ canvas, userEvent }, 'Import')
    await canvas.findByRole('alert')
  },
})

/** A bank that Moneta does not know. */
export const UnknownBank = meta.story({
  play: async ({ canvas, userEvent }) => {
    await give('unknown')({ canvas, userEvent })
    await title(canvas, 'This file is new to Moneta')
  },
})

/** Most columns are guessed. What is below follows every change. */
export const ShowColumns = meta.story({
  play: async ({ canvas, userEvent }) => {
    await UnknownBank.input.play?.({ canvas, userEvent } as never)
    await press({ canvas, userEvent }, /Show where things are/)
    await title(canvas, 'What is in each column?')
    await canvas.findByRole('button', { name: /New 6/ })
  },
})
export const ShowColumnsOnPhone = meta.story({ globals: phone, play: ShowColumns.input.play })

/** Without a date nothing can be read: it says what to choose. */
export const ColumnMissing = meta.story({
  play: async ({ canvas, userEvent }) => {
    await ShowColumns.input.play?.({ canvas, userEvent } as never)
    await choose({ canvas, userEvent }, 'Date', 'Not needed')
    await canvas.findByText('Choose which column has the date.')
  },
})

/** The new format is saved, and the next file like this one is known. */
export const TeachANewBank = meta.story({
  play: async ({ canvas, userEvent }) => {
    await ShowColumns.input.play?.({ canvas, userEvent } as never)
    await userEvent.type(canvas.getByLabelText('Name of the format'), 'Lakeside Bank')
    await press({ canvas, userEvent }, 'Save and continue')
    await title(canvas, '6 new payments')
    await canvas.findByText('export.csv · Lakeside Bank')
  },
})

/** Two formats fit the same file. */
export const SeveralBanks = meta.story({
  args: { formats: [...formats, { ...formats[0], id: 9, name: 'Swedbank, business account', kind: 'own' }] },
  play: async ({ canvas, userEvent }) => {
    await give('swedbank')({ canvas, userEvent })
    await title(canvas, 'Which bank is it from?')
  },
})

export const PasteText = meta.story({
  play: async ({ canvas, userEvent }) => {
    await press({ canvas, userEvent }, 'Paste text instead')
    const sheet = within(await screen.findByRole('dialog', { name: 'Paste text instead' }))
    const field = sheet.getByLabelText('Payments copied from the bank’s page')
    field.focus()
    await userEvent.paste('Date\tPayee\tAmount\n02.11.2026\tCorner Shop\t-14,20\n03.11.2026\tNorthwind Ltd\t1250,00')
    await userEvent.click(sheet.getByRole('button', { name: 'Continue' }))
    await title(canvas, 'This file is new to Moneta')
  },
})

export const NotAStatement = meta.story({
  play: async ({ canvas, userEvent }) => {
    await press({ canvas, userEvent }, 'Paste text instead')
    const sheet = within(await screen.findByRole('dialog', { name: 'Paste text instead' }))
    await userEvent.type(sheet.getByLabelText('Payments copied from the bank’s page'), 'hello')
    await userEvent.click(sheet.getByRole('button', { name: 'Continue' }))
    await sheet.findByRole('alert')
  },
})

export const UndoFromHistory = meta.story({
  play: async ({ canvas, userEvent }) => {
    await press({ canvas, userEvent }, /Shared Revolut Card/)
    await userEvent.click(await screen.findByRole('button', { name: 'Undo this import' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Undo the import' }))
    await screen.findByText('The import is undone: 21 payments removed.')
    await waitFor(() => expect(canvas.queryByRole('button', { name: /Shared Revolut Card/ })).not.toBeInTheDocument())
  },
})

export const OneImport = meta.story({
  play: async ({ canvas, userEvent }) => {
    await press({ canvas, userEvent }, /Shared Revolut Card/)
    await screen.findByRole('dialog', { name: 'Import' })
  },
})
export const OneImportOnPhone = meta.story({ globals: phone, play: OneImport.input.play })

export const NotImported = meta.story({
  args: { refuse: 'The payments were not saved. Please try again.' },
  play: async ({ canvas, userEvent }) => {
    await give('swedbank')({ canvas, userEvent })
    await press({ canvas, userEvent }, 'Import')
    await canvas.findByText('The payments were not saved. Please try again.')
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
