import preview from '#.storybook/preview'
import { LoadFailed } from '@/components/LoadFailed'

const meta = preview.meta({
  title: 'Components/LoadFailed',
  component: LoadFailed,
  args: {
    message: 'Cannot reach Moneta. Start it again from the Start menu, then try again.',
    onRetry: () => {},
  },
})

export const Default = meta.story()
