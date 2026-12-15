import preview from '#.storybook/preview'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const meta = preview.meta({
  title: 'UI/Label',
  component: Label,
  args: { htmlFor: 'account', children: 'Account' },
  render: (args) => (
    <div className="flex max-w-sm flex-col gap-2">
      <Label {...args} />
      <Input id="account" />
    </div>
  ),
})

export const Default = meta.story()
