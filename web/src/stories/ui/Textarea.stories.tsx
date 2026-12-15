import preview from '#.storybook/preview'
import { Textarea } from '@/components/ui/textarea'

const meta = preview.meta({
  title: 'UI/Textarea',
  component: Textarea,
  args: { 'aria-label': 'Note', placeholder: 'A note for yourself' },
})

export const Default = meta.story()
export const Disabled = meta.story({ args: { disabled: true } })
