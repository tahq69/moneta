import { ChevronDownIcon } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CategoryField } from '@/components/CategoryField'
import { Checkbox } from '@/components/ui/checkbox'
import { type Category, type CategoryView, useCategories } from '@/lib/categories'
import { describeRule, givenBy, type Pack, type PackRule, pickAll, pickKey, type Picks, resultName, type Wording } from '@/lib/rules'

type Props = {
  packs: Pack[]
  picks: Picks
  onPicks: (picks: Picks) => void
  categories: Category[]
}

/** Ready-made rules, a tick for all of a kind or for each one. */
export function PackList({ packs, ...props }: Props) {
  const views = useCategories(props.categories)
  return (
    <ul className="flex flex-col gap-2">
      {packs.map((pack) => (
        <PackLine key={pack.id} pack={pack} views={views} {...props} />
      ))}
    </ul>
  )
}

type LineProps = Omit<Props, 'packs'> & { pack: Pack; views: Map<number, CategoryView> }

function PackLine({ pack, views, picks, onPicks, categories }: LineProps) {
  const { t, i18n } = useTranslation()
  const id = useId()
  const [open, setOpen] = useState(!!pack.news)
  const all = pickAll([pack])
  const keys = pack.rules.map((rule) => pickKey(pack, rule))
  const on = keys.filter((key) => key in picks).length
  const free = Object.keys(all).length
  const wording: Wording = { t, language: i18n.language, accountOf: () => '', debtOf: () => '' }

  const without = (gone: string[]) => Object.fromEntries(Object.entries(picks).filter(([key]) => !gone.includes(key)))
  const examples = pack.rules
    .flatMap(({ conditions }) => conditions.flatMap((c) => (c.kind === 'text' ? c.words.slice(0, 1) : [])))
    .slice(0, 4)

  return (
    <li>
      <div className="flex min-h-14 items-center gap-4">
        <Checkbox
          id={`${id}-all`}
          aria-labelledby={`${id}-name`}
          aria-describedby={`${id}-count`}
          disabled={free === 0}
          checked={on === 0 ? false : on >= free || 'indeterminate'}
          onCheckedChange={(ticked) => onPicks(ticked === true ? { ...without(keys), ...all } : without(keys))}
        />
        <label htmlFor={`${id}-all`} className="min-w-0 flex-1 py-1 wrap-break-word">
          <span id={`${id}-name`} className="block text-lg">
            {pack.name}
          </span>
          <span id={`${id}-count`} className="block text-sm text-muted-foreground">
            {free === 0 ? t('rules.packHad') : `${t('categories.rules', { count: free })}: ${examples.join(', ')} …`}
          </span>
        </label>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-rules`}
          aria-label={t('rules.packOpen', { name: pack.name })}
          onClick={() => setOpen(!open)}
          className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full outline-none transition-colors hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring"
        >
          <ChevronDownIcon aria-hidden className={`size-5 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>
      <ul id={`${id}-rules`} hidden={!open} className="mb-4 pl-9">
        {pack.rules.map((rule) => {
          const key = pickKey(pack, rule)
          return (
            <RuleLine
              key={key}
              rule={rule}
              text={describeRule(rule, wording, 5)}
              // Ready-made rules do not know the debts of a household: they go by the number of the contract.
              name={resultName(rule, (id) => views.get(id)?.path, wording)}
              ticked={key in picks}
              onTick={(ticked) => onPicks(ticked ? { ...picks, [key]: givenBy(rule) } : without([key]))}
              category={picks[key]}
              onCategory={(category) => onPicks({ ...picks, [key]: category })}
              categories={categories}
            />
          )
        })}
      </ul>
    </li>
  )
}

type RuleProps = {
  rule: PackRule
  text: string
  /** What it gives. Missing: its category was deleted. */
  name?: string
  ticked: boolean
  onTick: (ticked: boolean) => void
  category?: Picks[string]
  onCategory: (category: number) => void
  categories: Category[]
}

function RuleLine({ rule, text, name, ticked, onTick, category, onCategory, categories }: RuleProps) {
  const { t } = useTranslation()
  const id = useId()
  return (
    <li className="py-2">
      <div className="flex items-start gap-4">
        <Checkbox
          id={id}
          className="mt-0.5"
          aria-labelledby={`${id}-name`}
          aria-describedby={`${id}-text`}
          disabled={rule.state === 'had'}
          checked={ticked || rule.state === 'had'}
          onCheckedChange={(next) => onTick(next === true)}
        />
        <label htmlFor={id} className="min-w-0 flex-1 wrap-break-word">
          <span id={`${id}-name`} className="block">
            {name ?? t('rules.packNoCategory')}
          </span>
          <span id={`${id}-text`} className="block text-sm text-muted-foreground">
            {text}
            {rule.state && <span className="block">{t(`rules.packStates.${rule.state}`)}</span>}
          </span>
        </label>
      </div>
      {ticked && !name && (
        <div className="mt-2 pl-9">
          <CategoryField
            compact
            label={t('transactions.category')}
            placeholder={t('transactions.chooseCategory')}
            categories={categories}
            about={text}
            value={typeof category === 'number' ? category : undefined}
            onValueChange={(value) => typeof value === 'number' && onCategory(value)}
          />
        </div>
      )}
    </li>
  )
}
