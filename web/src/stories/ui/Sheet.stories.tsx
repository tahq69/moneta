import { screen } from 'storybook/test'

import preview from '#.storybook/preview'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'

type Side = 'top' | 'right' | 'bottom' | 'left'

function Example({ side }: { side: Side }) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline">Filters</Button>
      </SheetTrigger>
      <SheetContent side={side}>
        <SheetHeader>
          <SheetTitle>Filters</SheetTitle>
          <SheetDescription>Show only some of the transactions.</SheetDescription>
        </SheetHeader>
        <SheetFooter>
          <SheetClose asChild>
            <Button>Show 37 transactions</Button>
          </SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

const meta = preview.meta({
  title: 'UI/Sheet',
  component: Example,
  parameters: { docs: { story: { inline: false, height: '400px' } } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Filters' }))
    await screen.findByRole('dialog')
  },
})

export const Right = meta.story({ args: { side: 'right' } })
export const Left = meta.story({ args: { side: 'left' } })
export const BottomOnPhone = meta.story({ args: { side: 'bottom' }, globals: { viewport: { value: 'phone' } } })
