import { expect, screen, waitFor, within } from 'storybook/test'

import { ADDRESS } from '#.storybook/fakeComputer'
import preview from '#.storybook/preview'
import { PrototypeStory } from '#.storybook/PrototypeStory'

const meta = preview.meta({
  title: 'Pages/General',
  component: PrototypeStory,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '1000px' } } },
  args: { path: '/settings/general' },
})

const onPhone = { viewport: { value: 'phone' } }
const on = { on: true, address: ADDRESS }

export const Default = meta.story({
  play: async ({ canvas }) => {
    await canvas.findByRole('heading', { name: 'Moneta on your phone' })
    await expect(canvas.getByRole('switch', { name: 'Phones at home can open Moneta' })).not.toBeChecked()
  },
})

/** On a phone there is nothing to set: it would lock itself out. */
export const OnPhone = meta.story({
  args: { phone: on, onPhone: true },
  globals: onPhone,
  play: async ({ canvas }) => {
    await canvas.findByText('You are on your phone now')
    await expect(canvas.queryByRole('switch')).not.toBeInTheDocument()
  },
})

/** Turned on: Windows may ask, then the code is there. */
export const TurnPhonesOn = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('switch', { name: 'Phones at home can open Moneta' }))
    await canvas.findByText(/^Windows may ask/)
    await canvas.findByRole('img', { name: /^The address of Moneta/ }, { timeout: 3000 })
  },
})
export const PhonesAreOn = meta.story({ args: { phone: on } })
export const PhonesInPublicNetwork = meta.story({ args: { phone: { ...on, problem: 'public' } } })

export const WhatsNew = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'What is new' }))
    const sheet = within(await screen.findByRole('dialog', { name: 'What is new' }))
    await userEvent.click(sheet.getByRole('button', { name: /^Show me: Choose where/ }))
    await canvas.findByRole('heading', { name: 'Where they are kept' })
  },
})

export const ChangeTheLanguage = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByLabelText('Language for everybody new'))
    await userEvent.click(await screen.findByRole('option', { name: 'Latviešu' }))
    await waitFor(() => expect(canvas.getByLabelText('Language for everybody new')).toHaveTextContent('Latviešu'))
  },
})

/** The switch goes back and says why. */
export const Refused = meta.story({
  args: { refuse: 'Windows did not allow it. Restart the computer and try again.' },
  play: async ({ canvas, userEvent }) => {
    const start = await canvas.findByRole('switch', { name: 'Start Moneta with Windows' })
    await userEvent.click(start)
    await screen.findByText(/^Windows did not allow it/)
    await waitFor(() => expect(start).toBeChecked())
  },
})

export const Loading = meta.story({ args: { loading: true } })
export const Failed = meta.story({ args: { error: 'Moneta cannot read the settings of this computer. Try again.' } })

export const InLatvian = meta.story({ args: { phone: on }, globals: { language: 'lv' } })
export const InLatvianOnPhone = meta.story({ args: { phone: on, onPhone: true }, globals: { ...onPhone, language: 'lv' } })
export const InRussian = meta.story({ args: { phone: on }, globals: { language: 'ru' } })
export const InRussianOnPhone = meta.story({ args: { phone: on, onPhone: true }, globals: { ...onPhone, language: 'ru' } })
