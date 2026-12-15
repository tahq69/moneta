import preview from '#.storybook/preview'

import { Aura } from './Aura'
import { Studio } from './Studio'
import { Tide } from './Tide'

// Design directions for the whole app, all with the same invented month. Temporary: when one is
// chosen, its look moves into the app and this folder goes.
const meta = preview.meta({
  title: 'Directions/Candidates',
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '800px' } } },
})

const phone = { viewport: { value: 'phone' } }

export const Water = meta.story({ name: '1 Tide', render: () => <Tide /> })
export const WaterOnPhone = meta.story({ name: '1 Tide, phone', render: () => <Tide />, globals: phone })
export const Light = meta.story({ name: '2 Aura', render: () => <Aura /> })
export const LightOnPhone = meta.story({ name: '2 Aura, phone', render: () => <Aura />, globals: phone })
export const Tool = meta.story({ name: '3 Studio', render: () => <Studio /> })
export const ToolOnPhone = meta.story({ name: '3 Studio, phone', render: () => <Studio />, globals: phone })
