import { FileDownIcon } from 'lucide-react'

import preview from '#.storybook/preview'
import { Button } from '@/components/ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'

const meta = preview.meta({ title: 'UI/Empty', component: Empty })

export const Default = meta.story({
  render: () => (
    <Empty className="border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <FileDownIcon />
        </EmptyMedia>
        <EmptyTitle>No transactions yet</EmptyTitle>
        <EmptyDescription>Import a statement from your bank to see where the money goes.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button>Import a statement</Button>
      </EmptyContent>
    </Empty>
  ),
})
