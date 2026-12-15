import preview from '#.storybook/preview'
import { SubmitButton } from '@/components/SubmitButton'

const meta = preview.meta({
  title: 'Components/SubmitButton',
  component: SubmitButton,
  args: { pending: false, children: 'Save' },
})

export const Default = meta.story()
export const Pending = meta.story({ args: { pending: true } })
