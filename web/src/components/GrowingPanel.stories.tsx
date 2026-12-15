import { expect } from 'storybook/test'

import preview from '#.storybook/preview'
import { Columns } from '@/components/Columns'
import { GrowingPanel } from '@/components/GrowingPanel'
import { Slide } from '@/components/Slide'
import { StepTitle } from '@/components/StepTitle'
import { Button } from '@/components/ui/button'
import { usePages } from '@/lib/usePages'

// Columns, StepTitle, GrowingPanel and Slide together: pages that follow each other in one place.
function Example() {
  const { page, move, show } = usePages<'one' | 'two' | 'three'>('one')
  return (
    <Columns
      wide={page === 'three'}
      side={<StepTitle page={page} move={move} title={`Page ${page}`} text="The title stays at one place." />}
    >
      <GrowingPanel page={page}>
        <Slide key={page} move={move} order={2} className={page === 'two' ? 'h-80' : 'h-40'}>
          <div className="flex gap-2">
            {page !== 'one' && <Button onClick={() => show(page === 'three' ? 'two' : 'one', -1)}>Back</Button>}
            {page !== 'three' && <Button onClick={() => show(page === 'one' ? 'two' : 'three')}>Continue</Button>}
          </div>
        </Slide>
      </GrowingPanel>
    </Columns>
  )
}

const meta = preview.meta({
  title: 'Blocks/Pages that follow each other',
  component: Example,
  parameters: { docs: { story: { inline: false, height: '560px' } } },
})

export const Default = meta.story()
/** The new title gets the focus, so keyboards and screen readers follow. */
export const Walk = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Continue' }))
    await expect(await canvas.findByRole('heading', { name: 'Page two' })).toHaveFocus()
    await userEvent.click(canvas.getByRole('button', { name: 'Continue' }))
    await canvas.findByRole('heading', { name: 'Page three' })
  },
})
