import { expect, screen, within } from 'storybook/test'

import preview from '#.storybook/preview'
import { NewsNotice } from '@/components/NewsNotice'

const releases = [
  { version: '0.2.0', date: '2026-12-18', notes: [{ text: 'Backups are made every day, and you can choose where they go.', to: '/settings/backups' }] },
  { version: '0.1.0', date: '2026-12-01', notes: [{ text: 'The first version.' }] },
]

const meta = preview.meta({
  title: 'Blocks/NewsNotice',
  component: NewsNotice,
  parameters: {
    layout: 'fullscreen',
    docs: { story: { inline: false, height: '500px' } },
    api: { 'GET /api/news': { releases, unseen: 1 } },
  },
})

/** Only what this person has not seen: 0.1.0 was read before. */
export const AfterAnUpdate = meta.story({
  play: async () => {
    const sheet = within(await screen.findByRole('dialog', { name: 'Moneta is now 0.2.0' }))
    await expect(sheet.getByText(/^Backups are made every day/)).toBeInTheDocument()
    await expect(sheet.queryByText('The first version.')).toBeNull()
  },
})

export const OnPhone = AfterAnUpdate.extend({ globals: { viewport: { value: 'phone' } } })
