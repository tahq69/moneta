import { expect, fn, screen, waitFor } from 'storybook/test'

import { newPacks, packs, packsWithoutCategory } from '#.storybook/fakeRules'
import { categories } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { PacksSheet } from '@/components/PacksSheet'

const meta = preview.meta({
  title: 'Blocks/PacksSheet',
  component: PacksSheet,
  parameters: { docs: { story: { inline: false, height: '760px' } } },
  args: { open: true, onClose: fn(), packs: newPacks, categories, onAdd: fn(() => Promise.resolve()) },
})

export const Default = meta.story()
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })

/** What came with an update is ticked already. */
export const NewRules = meta.story({
  args: { packs },
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Add 4 rules' }))
    await waitFor(() => expect(args.onAdd).toHaveBeenCalledOnce())
  },
})

export const NothingTicked = meta.story({
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Add' }))
    await screen.findByText('Tick the rules you want to add.')
  },
})

export const CategoryMissing = meta.story({
  args: { packs: packsWithoutCategory },
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Swedbank: fees and cash' }))
    await userEvent.click(screen.getByRole('button', { name: 'Add 2 rules' }))
    await screen.findByText('Choose a category for every rule that has none.')
  },
})
