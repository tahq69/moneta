import preview from '#.storybook/preview'
import { UpdateNotice } from '@/components/UpdateNotice'

const meta = preview.meta({
  title: 'Blocks/UpdateNotice',
  component: UpdateNotice,
  parameters: {
    layout: 'fullscreen',
    docs: { story: { inline: false, height: '80px' } },
    api: { 'GET /api/update': { enabled: true, available: { version: '0.2.0', notes: [] } } },
  },
  play: async ({ canvas }) => {
    await canvas.findByRole('status')
  },
})

export const Default = meta.story()
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })
