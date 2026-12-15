import preview from '#.storybook/preview'
import { AppSidebar } from '@/components/AppSidebar'
import { SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'

const meta = preview.meta({
  title: 'Blocks/AppSidebar',
  component: AppSidebar,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '450px' } } },
})

export const Expanded = meta.story({
  decorators: [
    (Story) => (
      <SidebarProvider>
        <Story />
      </SidebarProvider>
    ),
  ],
})

export const Collapsed = meta.story({
  parameters: { path: '/debts' },
  decorators: [
    (Story) => (
      <SidebarProvider defaultOpen={false}>
        <Story />
      </SidebarProvider>
    ),
  ],
})

/** On a phone the sidebar is a sheet behind the button in the header. */
export const OnPhone = meta.story({
  globals: { viewport: { value: 'phone' } },
  decorators: [
    (Story) => (
      <SidebarProvider>
        <Story />
        <SidebarTrigger aria-label="Open the menu" />
      </SidebarProvider>
    ),
  ],
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Open the menu' }))
  },
})
