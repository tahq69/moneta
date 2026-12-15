import preview from '#.storybook/preview'
import { Checkbox } from '@/components/ui/checkbox'

const meta = preview.meta({
  title: 'UI/Checkbox',
  component: Checkbox,
  args: { 'aria-label': 'Old Town Bistro' },
})

export const Off = meta.story()
export const On = meta.story({ args: { defaultChecked: true } })
/** Only some of what it stands for. */
export const Some = meta.story({ args: { defaultChecked: 'indeterminate' } })
export const Disabled = meta.story({ args: { defaultChecked: true, disabled: true } })
