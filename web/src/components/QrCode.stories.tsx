import preview from '#.storybook/preview'
import { QrCode } from '@/components/QrCode'

const meta = preview.meta({
  title: 'Components/QrCode',
  component: QrCode,
  args: { value: 'http://192.168.1.24:47800', label: 'The address of Moneta' },
})

/** Dark on light in both themes: many cameras read nothing else. */
export const Default = meta.story()

/** A long address has smaller squares in the same space. */
export const Long = meta.story({ args: { value: 'http://moneta-in-the-living-room.home.example:47800/settings/general' } })
