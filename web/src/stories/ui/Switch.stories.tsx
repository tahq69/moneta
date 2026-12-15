import preview from '#.storybook/preview'
import { Switch } from '@/components/ui/switch'

const meta = preview.meta({
  title: 'UI/Switch',
  component: Switch,
  args: { 'aria-label': 'Start with Windows' },
})

export const Off = meta.story()
export const On = meta.story({ args: { defaultChecked: true } })
export const Disabled = meta.story({ args: { defaultChecked: true, disabled: true } })
