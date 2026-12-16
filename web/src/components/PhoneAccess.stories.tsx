import { useState } from 'react'
import { expect, waitFor } from 'storybook/test'

import { ADDRESS } from '#.storybook/fakeComputer'
import preview from '#.storybook/preview'
import { PhoneAccess } from '@/components/PhoneAccess'

const meta = preview.meta({
  title: 'Blocks/PhoneAccess',
  component: PhoneAccess,
  args: { access: { on: false }, onChange: () => Promise.resolve(), here: true },
  render: function Render(args) {
    const [access, setAccess] = useState(args.access)
    return (
      <div className="max-w-4xl">
        <PhoneAccess
          {...args}
          access={access}
          onChange={async (on) => {
            await args.onChange(on)
            setAccess(on ? { on, address: ADDRESS } : { on })
          }}
        />
      </div>
    )
  },
})

const onPhone = { viewport: { value: 'phone' } }
const SWITCH = 'Phones at home can open Moneta'

export const Off = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('switch', { name: SWITCH }))
    await canvas.findByRole('img', { name: /^The address of Moneta/ })
    await canvas.findByText(ADDRESS)
    await userEvent.click(canvas.getByRole('switch', { name: SWITCH }))
    await waitFor(() => expect(canvas.queryByText(ADDRESS)).not.toBeInTheDocument())
  },
})

/** Windows asks in its own window. People are told before they see it. */
export const WindowsAsks = meta.story({
  args: { onChange: () => new Promise(() => {}) },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('switch', { name: SWITCH }))
    await expect(await canvas.findByRole('status')).toHaveTextContent('Press “Allow”')
  },
})

export const On = meta.story({ args: { access: { on: true, address: ADDRESS } } })
/** A narrow window on the computer. */
export const OnInNarrowWindow = meta.story({ ...On.input, globals: onPhone })

/** What can be wrong when the phone opens nothing. */
export const Help = meta.story({
  ...On.input,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'The phone does not open it?' }))
    await canvas.findByText(/not on mobile data/)
  },
})

/** There is no address to scan yet. */
export const Offline = meta.story({ args: { access: { on: true, problem: 'offline' } } })
export const PublicNetwork = meta.story({ args: { access: { on: true, address: ADDRESS, problem: 'public' } } })
export const Blocked = meta.story({ args: { access: { on: true, address: ADDRESS, problem: 'blocked' } } })

export const Refused = meta.story({
  args: { onChange: () => Promise.reject(new Error('Moneta could not open itself to your home. Restart Moneta and try again.')) },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('switch', { name: SWITCH }))
    await canvas.findByRole('alert')
    await expect(canvas.getByRole('switch', { name: SWITCH })).not.toBeChecked()
  },
})

/** A phone cannot turn it off: it would lock itself out. */
export const SeenOnThePhone = meta.story({ args: { access: { on: true, address: ADDRESS }, here: false }, globals: onPhone })
