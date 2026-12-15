import preview from '#.storybook/preview'
import { AuthCard } from '@/components/AuthCard'
import { Button } from '@/components/ui/button'

const meta = preview.meta({
  title: 'Blocks/AuthCard',
  component: AuthCard,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '450px' } } },
  args: {
    title: 'A title',
    description: 'One sentence that says what this page is for.',
    children: <Button>Continue</Button>,
  },
})

export const Default = meta.story()
