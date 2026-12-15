import { screen } from 'storybook/test'

import { openMenu } from '#.storybook/a11y'
import preview from '#.storybook/preview'
import { AppDock } from '@/components/AppDock'

const meta = preview.meta({
  title: 'Blocks/AppDock',
  component: AppDock,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '480px' } } },
})

const phone = { viewport: { value: 'phone' } }

export const Desktop = meta.story({ parameters: { path: '/debts' } })
export const Phone = meta.story({ globals: phone })

/** The page is behind "More", so that button is marked. */
export const PhoneOnAHiddenPage = meta.story({ parameters: { path: '/settings/general' }, globals: phone })

export const PhoneMoreOpen = meta.story({
  parameters: { a11y: openMenu },
  globals: phone,
  play: async ({ canvas, canvasElement, userEvent }) => {
    // The tests run the story wider than a phone unless the viewport is applied.
    if (canvasElement.ownerDocument.defaultView!.innerWidth >= 768) return
    await userEvent.click(canvas.getByRole('button', { name: 'More' }))
    await screen.findByRole('menuitem', { name: 'Settings' })
  },
})
