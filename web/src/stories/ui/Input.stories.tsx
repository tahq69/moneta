import preview from '#.storybook/preview'
import { Input } from '@/components/ui/input'

const meta = preview.meta({
  title: 'UI/Input',
  component: Input,
  args: { 'aria-label': 'Name', className: 'max-w-sm' },
})

export const Default = meta.story({ args: { defaultValue: 'Everyday account' } })
export const Placeholder = meta.story({ args: { placeholder: 'Search transactions' } })
export const Invalid = meta.story({ args: { defaultValue: '32', 'aria-invalid': true } })
export const Disabled = meta.story({ args: { defaultValue: 'Everyday account', disabled: true } })
export const File = meta.story({ args: { type: 'file', 'aria-label': 'Statement' } })
