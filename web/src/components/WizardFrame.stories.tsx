import preview from '#.storybook/preview'
import { Button } from '@/components/ui/button'
import { WizardFrame } from '@/components/WizardFrame'

const meta = preview.meta({
  title: 'Blocks/WizardFrame',
  component: WizardFrame,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '600px' } } },
  args: {
    page: 'banks',
    title: 'Which banks do you use?',
    text: 'Moneta gets ready to read their statements.',
    step: 5,
    count: 6,
    tint: 'var(--series-3)',
    children: <Button>Continue</Button>,
  },
})

export const Default = meta.story()
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })
/** After the last step. */
export const AllStepsDone = meta.story({ args: { step: 7, tint: 'var(--series-6)' } })
