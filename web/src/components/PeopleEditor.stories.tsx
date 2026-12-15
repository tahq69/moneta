import { screen } from 'storybook/test'

import { people } from '#.storybook/fakeHousehold'
import preview from '#.storybook/preview'
import { Panel } from '@/components/Panel'
import { PeopleEditor } from '@/components/PeopleEditor'

const meta = preview.meta({
  title: 'Blocks/PeopleEditor',
  component: PeopleEditor,
  parameters: { docs: { story: { inline: false, height: '480px' } } },
  args: { people, onSave: () => Promise.resolve(), onRemove: () => {} },
  decorators: [
    (Story) => (
      <Panel className="max-w-xl">
        <Story />
      </Panel>
    ),
  ],
})

export const Default = meta.story()
export const OnlyYou = meta.story({ args: { people: people.slice(0, 1) } })

/** Numbers of accounts, and a login that was turned off. */
export const WithAccounts = meta.story({
  args: {
    people: [{ ...people[0], accounts: 3 }, { ...people[1], active: false, accounts: 1 }, people[2]],
  },
})

export const Open = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: /Jānis/ }))
    await screen.findByRole('dialog', { name: 'Jānis' })
  },
})
