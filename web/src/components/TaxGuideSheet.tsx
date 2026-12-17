import { CheckIcon, XIcon } from 'lucide-react'
import { type ReactNode, useId } from 'react'
import { useTranslation } from 'react-i18next'

import { FormSheet } from '@/components/FormSheet'
import { formatMoney, formatRate } from '@/lib/format'
import type { TaxLimits } from '@/lib/tax'

const STEPS = ['open', 'look', 'add', 'family', 'papers'] as const
const COUNTS = ['health', 'insurance', 'studies', 'hobby', 'donation', 'savings'] as const
const NOT = ['medicine', 'glasses', 'school', 'paid'] as const
const LIMITS = ['joint', 'next', 'savings', 'rate'] as const

type Props = { open: boolean; onClose: () => void; limits: TaxLimits }

/** How to get the money: what to do in the declaration, what counts, and how much of it. */
export function TaxGuideSheet({ open, onClose, limits }: Props) {
  const { t, i18n } = useTranslation()
  const values = {
    joint: formatMoney(limits.joint, i18n.language),
    savings: formatMoney(limits.savings, i18n.language),
    rate: formatRate(limits.rate, i18n.language),
  }
  const link = (href: string, name: string) => (
    <a href={href} target="_blank" rel="noreferrer" className="rounded-sm underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring">
      {name}
    </a>
  )
  return (
    <FormSheet open={open} onClose={onClose} title={t('tax.guide')}>
      <div className="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto px-5 pt-1 pb-8 md:px-7">
        <ol className="flex flex-col gap-4">
          {STEPS.map((step, i) => (
            <li key={step} className="flex gap-3">
              <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-secondary text-sm">
                {i + 1}
              </span>
              <span className="min-w-0 text-pretty">
                {t(`tax.steps.${step}`)} {step === 'open' && link('https://eds.vid.gov.lv', 'eds.vid.gov.lv')}
              </span>
            </li>
          ))}
        </ol>
        <Part title={t('tax.counts')}>
          {COUNTS.map((key) => (
            <Line key={key} icon={<CheckIcon aria-hidden className="text-positive" />}>
              {t(`tax.countsList.${key}`)}
            </Line>
          ))}
        </Part>
        <Part title={t('tax.countsNot')}>
          {NOT.map((key) => (
            <Line key={key} icon={<XIcon aria-hidden className="text-muted-foreground" />}>
              {t(`tax.countsNotList.${key}`)}
            </Line>
          ))}
        </Part>
        <Part title={t('tax.howMuch')}>
          {LIMITS.map((key) => (
            <li key={key} className="text-pretty">
              {t(`tax.limitsList.${key}`, values)}
            </li>
          ))}
        </Part>
        <p className="text-sm text-pretty text-muted-foreground">
          {t('tax.source', { year: limits.year })} {link('https://www.vid.gov.lv', 'vid.gov.lv')}
        </p>
      </div>
    </FormSheet>
  )
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id}>
      <h3 id={id} className="mb-3 text-lg font-medium">
        {title}
      </h3>
      <ul className="flex flex-col gap-3">{children}</ul>
    </section>
  )
}

function Line({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <li className="flex gap-3 text-pretty [&>svg]:mt-1 [&>svg]:size-4 [&>svg]:shrink-0">
      {icon}
      <span className="min-w-0">{children}</span>
    </li>
  )
}
