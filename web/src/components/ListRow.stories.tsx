import preview from '#.storybook/preview'
import { ListRow } from '@/components/ListRow'
import { AccountIcon, Mark, PersonMark } from '@/components/Mark'

const meta = preview.meta({
  title: 'Components/ListRow',
  component: ListRow,
  args: { title: 'Swedbank Checking', onClick: () => {} },
  decorators: [
    (Story) => (
      <div className="max-w-md px-3">
        <Story />
      </div>
    ),
  ],
})

export const Default = meta.story()

export const WithEverything = meta.story({
  args: { mark: <PersonMark person={{ id: 1, name: 'Anna' }} />, title: 'Anna', detail: 'Logs in as anna', end: '3 accounts' },
})

/** It wraps and never pushes the amount out. */
export const LongName = meta.story({
  args: {
    mark: (
      <Mark>
        <AccountIcon type="investment" />
      </Mark>
    ),
    title: 'Swedbank Life Investment · for the university of both children',
    end: '€12,875.40',
  },
})

/** It does not count. Next to the others it steps back, its picture without a colour. */
export const Faint = meta.story({
  args: {
    mark: (
      <Mark>
        <AccountIcon type="savings" />
      </Mark>
    ),
    title: 'Swedbank Savings',
    detail: '9 May 2026 · not counted',
    end: '€500.00',
    faint: true,
  },
})

/** Without anything to open. */
export const OnlyShows = meta.story({
  args: { mark: <PersonMark person={{ id: 1, name: 'Anna' }} />, title: 'Anna (You)', onClick: undefined },
})
