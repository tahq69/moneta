import preview from '#.storybook/preview'
import { AccountIcon, Mark, PersonMark } from '@/components/Mark'
import { ACCOUNT_TYPES } from '@/lib/accounts'

const meta = preview.meta({ title: 'Components/Mark', component: Mark })

const names = ['Anna', 'Jānis', 'Mia', 'Оля', 'Pēteris', 'Laura', 'Emīls', 'Zane']

/** A person keeps their colour everywhere. "Shared" has none. */
export const People = meta.story({
  render: () => (
    <div className="flex flex-wrap gap-3">
      {names.map((name, i) => (
        <PersonMark key={name} person={{ id: i + 1, name }} />
      ))}
      <PersonMark person="shared" />
    </div>
  ),
})

export const Accounts = meta.story({
  render: () => (
    <div className="flex flex-wrap gap-3">
      {ACCOUNT_TYPES.map((type) => (
        <Mark key={type}>
          <AccountIcon type={type} />
        </Mark>
      ))}
    </div>
  ),
})
