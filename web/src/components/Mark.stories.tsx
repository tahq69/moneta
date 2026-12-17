import { debtViews } from '#.storybook/fakeDebts'
import { tags } from '#.storybook/fakeTags'
import { categories } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { AccountIcon, CategoryMark, DebtMark, Mark, PersonMark, SeriesMark, TagMark, TaxMark } from '@/components/Mark'
import { ACCOUNT_TYPES } from '@/lib/accounts'
import { viewCategories } from '@/lib/categories'
import { TAX_KINDS } from '@/lib/tax'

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

/** A debt keeps its colour too. Without one: any debt, found by its contract number. */
export const Debts = meta.story({
  render: () => (
    <div className="flex flex-wrap gap-3">
      {debtViews.map((debt) => (
        <DebtMark key={debt.id} debt={debt} />
      ))}
      <DebtMark />
    </div>
  ),
})

/** A recurring payment looks like its category; the sign of repeating stands for those without one. */
export const Recurring = meta.story({
  render: () => (
    <div className="flex flex-wrap gap-3">
      <SeriesMark category={viewCategories(categories, 'en').get(1)} />
      <SeriesMark kind="move" />
      <SeriesMark />
    </div>
  ),
})

export const Tags = meta.story({
  render: () => (
    <div className="flex flex-wrap gap-3">
      {tags.map((tag) => (
        <TagMark key={tag.id} tag={tag} />
      ))}
      <TagMark />
    </div>
  ),
})

/** A category has the colour of the one it is a part of. A question mark: it has none yet. */
export const Categories = meta.story({
  render: () => (
    <div className="flex max-w-lg flex-wrap gap-3">
      <CategoryMark />
      {[...viewCategories(categories, 'en').values()].map((view) => (
        <CategoryMark key={view.id} category={view} />
      ))}
    </div>
  ),
})

/** What the state gives tax back for. */
export const TaxRefund = meta.story({
  render: () => (
    <div className="flex flex-wrap gap-3">
      {TAX_KINDS.map((kind) => (
        <TaxMark key={kind} kind={kind} />
      ))}
    </div>
  ),
})
