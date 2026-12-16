import { useState } from 'react'
import { expect, fn } from 'storybook/test'

import { newPacks, packs, packsWithoutCategory } from '#.storybook/fakeRules'
import { categories } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { PackList } from '@/components/PackList'
import { pickAll } from '@/lib/rules'

const meta = preview.meta({
  title: 'Blocks/PackList',
  component: PackList,
  args: { packs: newPacks, picks: pickAll(newPacks), onPicks: fn(), categories },
  render: function Render(args) {
    const [picks, setPicks] = useState(args.picks)
    return (
      <div className="max-w-md">
        <PackList
          {...args}
          picks={picks}
          onPicks={(next) => {
            setPicks(next)
            args.onPicks(next)
          }}
        />
      </div>
    )
  },
})

/** A tick for all rules of a kind. Opened, each rule has its own. */
export const Default = meta.story({
  play: async ({ canvas, userEvent }) => {
    const all = canvas.getByRole('checkbox', { name: 'Swedbank: fees and cash' })
    await userEvent.click(canvas.getByRole('button', { name: /Show the rules of “Swedbank: fees/ }))
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Bank fees' }))
    await expect(all).toBePartiallyChecked()
    await userEvent.click(all)
    await expect(all).toBeChecked()
    await expect(canvas.getByRole('checkbox', { name: 'Bank fees' })).toBeChecked()
  },
})

export const NothingChosen = meta.story({ args: { picks: {} } })

/** Some are here already, one was deleted, and the rest is new: that kind is open. */
export const AfterAnUpdate = meta.story({ args: { packs, picks: pickAll(packs.slice(0, 1)) } })

/** The household deleted the category: the rule asks for another one. */
export const WithoutCategory = meta.story({
  args: { packs: packsWithoutCategory, picks: pickAll(packsWithoutCategory) },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: /Show the rules of “Swedbank: fees/ }))
    await canvas.findByRole('checkbox', { name: 'Its category was deleted' })
  },
})
