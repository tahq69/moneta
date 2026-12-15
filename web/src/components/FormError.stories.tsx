import preview from '#.storybook/preview'
import { FormError } from '@/components/FormError'

const meta = preview.meta({
  title: 'Components/FormError',
  component: FormError,
  args: { message: 'Wrong username or password. Try again.' },
})

export const Default = meta.story()

export const LongMessage = meta.story({
  args: {
    message:
      'Cannot reach Moneta. Check that it is running: look for its icon next to the clock, or start it from the Start menu. Then try again.',
  },
})
