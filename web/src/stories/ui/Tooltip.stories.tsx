import { screen } from 'storybook/test'

import preview from '#.storybook/preview'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

const meta = preview.meta({ title: 'UI/Tooltip', component: Tooltip, parameters: { layout: 'centered' } })

export const Default = meta.story({
  render: () => (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="outline">Debt-free month</Button>
      </TooltipTrigger>
      <TooltipContent>If you keep paying as you do now</TooltipContent>
    </Tooltip>
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.hover(canvas.getByRole('button'))
    await screen.findByRole('tooltip')
  },
})
