import preview from '#.storybook/preview'

import { Aura } from './Aura'

// The chosen look on an invented month. The app's frame already uses it (index.css, AppLayout);
// this stays as the model for the dashboard until that page is designed.
const meta = preview.meta({
  title: 'Directions/Aura',
  component: Aura,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '800px' } } },
})

export const Desktop = meta.story()
export const Phone = meta.story({ globals: { viewport: { value: 'phone' } } })
