import preview from '#.storybook/preview'
import { Skeleton } from '@/components/ui/skeleton'

const meta = preview.meta({ title: 'UI/Skeleton', component: Skeleton })

export const ListRow = meta.story({
  render: () => (
    <div className="flex max-w-sm items-center gap-3">
      <Skeleton className="size-9 rounded-full" />
      <div className="flex flex-1 flex-col gap-2">
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
      </div>
    </div>
  ),
})
