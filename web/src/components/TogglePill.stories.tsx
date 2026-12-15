import { useState } from 'react'
import { expect } from 'storybook/test'

import preview from '#.storybook/preview'
import { TogglePill } from '@/components/TogglePill'
import { BANKS } from '@/lib/accounts'

const meta = preview.meta({
  title: 'Components/TogglePill',
  component: TogglePill,
  args: { pressed: false, onClick: () => {}, children: 'Swedbank' },
})

export const Off = meta.story()
export const On = meta.story({ args: { pressed: true } })

export const SeveralAtOnce = meta.story({
  render: function Render() {
    const [on, setOn] = useState(['Swedbank'])
    return (
      <div role="group" aria-label="Banks" className="flex max-w-md flex-wrap gap-2">
        {BANKS.map((b) => (
          <TogglePill
            key={b}
            pressed={on.includes(b)}
            onClick={() => setOn(on.includes(b) ? on.filter((x) => x !== b) : [...on, b])}
          >
            {b}
          </TogglePill>
        ))}
      </div>
    )
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Revolut' }))
    await expect(canvas.getAllByRole('button', { pressed: true })).toHaveLength(2)
  },
})
