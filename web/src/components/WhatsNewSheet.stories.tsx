import { expect, fn, screen, within } from 'storybook/test'

import { releases } from '#.storybook/fakeComputer'
import preview from '#.storybook/preview'
import { WhatsNewSheet } from '@/components/WhatsNewSheet'

const meta = preview.meta({
  title: 'Blocks/WhatsNewSheet',
  component: WhatsNewSheet,
  parameters: { docs: { story: { inline: false, height: '650px' } } },
  args: { open: true, onClose: fn(), onOpen: fn(), releases },
})

/** Every version, from Settings. */
export const AllVersions = meta.story({
  play: async ({ args, userEvent }) => {
    const sheet = within(await screen.findByRole('dialog', { name: 'What is new' }))
    await expect(sheet.getAllByRole('heading', { level: 3 })).toHaveLength(3)
    await userEvent.click(sheet.getByRole('button', { name: /^Show me: Choose where your backups/ }))
    await expect(args.onClose).toHaveBeenCalled()
    await expect(args.onOpen).toHaveBeenCalledWith('/settings/backups')
  },
})

/** Opens by itself the first time after an update. */
export const AfterAnUpdate = meta.story({
  args: { updated: true, releases: releases.slice(0, 1) },
  play: async ({ args, userEvent }) => {
    const sheet = within(await screen.findByRole('dialog', { name: 'Moneta is now 0.3.0' }))
    await userEvent.click(sheet.getByRole('button', { name: 'Got it' }))
    await expect(args.onClose).toHaveBeenCalled()
  },
})
export const AfterAnUpdateOnPhone = meta.story({
  args: { updated: true, releases: releases.slice(0, 1) },
  globals: { viewport: { value: 'phone' } },
})

/** Somebody was away for a while. */
export const AfterTwoUpdates = meta.story({ args: { updated: true, releases: releases.slice(0, 2) } })
