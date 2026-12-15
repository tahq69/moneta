import { fn } from 'storybook/test'

import { formats } from '#.storybook/fakeStatements'
import preview from '#.storybook/preview'
import { FormatSheet } from '@/components/FormatSheet'

const meta = preview.meta({
  title: 'Blocks/FormatSheet',
  component: FormatSheet,
  parameters: { docs: { story: { inline: false, height: '760px' } } },
  args: {
    open: true,
    onClose: fn(),
    format: formats[0],
    onRename: fn(() => Promise.resolve()),
    onReset: fn(),
    onDelete: fn(),
  },
})

export const Ready = meta.story()
export const Changed = meta.story({ args: { format: { ...formats[0], changed: true } } })
export const NewerVersion = meta.story({ args: { format: formats[1] } })
export const Own = meta.story({ args: { format: formats[3] } })
export const OwnOnPhone = meta.story({ args: { format: formats[3] }, globals: { viewport: { value: 'phone' } } })
export const BuiltIn = meta.story({ args: { format: formats[2] } })
