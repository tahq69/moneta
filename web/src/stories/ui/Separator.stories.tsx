import preview from '#.storybook/preview'
import { Separator } from '@/components/ui/separator'

const meta = preview.meta({ title: 'UI/Separator', component: Separator })

export const Horizontal = meta.story({
  render: () => (
    <div className="flex max-w-sm flex-col gap-3 text-sm">
      <p>Income</p>
      <Separator />
      <p>Spending</p>
    </div>
  ),
})

export const Vertical = meta.story({
  render: () => (
    <div className="flex h-5 items-center gap-3 text-sm">
      <span>Paid</span>
      <Separator orientation="vertical" />
      <span>Still due</span>
    </div>
  ),
})
