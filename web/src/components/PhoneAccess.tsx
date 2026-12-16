import { ChevronDownIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { FormError } from '@/components/FormError'
import { Message } from '@/components/Message'
import { QrCode } from '@/components/QrCode'
import { SwitchField } from '@/components/SwitchField'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import type { PhoneAccess as Access } from '@/lib/computer'
import { onThisPc } from '@/lib/device'

const STEPS = ['wifi', 'scan', 'login'] as const
const CHECKS = ['sameWifi', 'awake', 'firewall', 'router'] as const

type Props = {
  access: Access
  /** Resolves when Moneta listens, which is after people answered the question of Windows. */
  onChange: (on: boolean) => Promise<unknown>
  /** Only there it can be turned on and off: a phone would lock itself out. */
  here?: boolean
}

/** Moneta on the phone: turned on, then scanned. Everything stays inside the home. */
export function PhoneAccess({ access, onChange, here = onThisPc() }: Props) {
  const { t } = useTranslation()
  const [turning, setTurning] = useState<boolean>()
  const [error, setError] = useState<string>()
  const [helping, setHelping] = useState(false)
  const { on, address, problem } = access

  async function turn(next: boolean) {
    setTurning(next)
    setError(undefined)
    try {
      await onChange(next)
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setTurning(undefined)
    }
  }

  if (!here) {
    return (
      <Message tone="positive" title={t('phone.onPhone')}>
        {t('phone.onPhoneHint')}
      </Message>
    )
  }
  return (
    <div className="flex flex-col gap-6">
      <div className="max-w-xl">
        <SwitchField
          label={t('phone.switch')}
          hint={t('phone.switchHint')}
          checked={turning ?? on}
          disabled={turning !== undefined}
          onCheckedChange={(next) => void turn(next)}
        />
      </div>
      {turning && (
        <p role="status" className="flex max-w-xl items-start gap-3 text-pretty">
          <Spinner aria-hidden className="mt-1 shrink-0" />
          {t('phone.asking')}
        </p>
      )}
      <FormError message={error} />
      {on && !turning && (
        <>
          {problem && (
            <Message tone="warning" title={t(`phone.problems.${problem}`)} className="max-w-xl">
              {t(`phone.problems.${problem}Hint`)}
            </Message>
          )}
          {address && (
            <div className="flex animate-in flex-wrap items-center gap-x-10 gap-y-6 duration-500 fade-in slide-in-from-top-2 motion-reduce:animate-none">
              <QrCode value={address} label={t('phone.code')} />
              <div className="min-w-0 flex-1 basis-72">
                <ol className="flex flex-col gap-3">
                  {STEPS.map((step, i) => (
                    <li key={step} className="flex gap-3">
                      <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-secondary text-sm">
                        {i + 1}
                      </span>
                      <span className="text-pretty">{t(`phone.steps.${step}`)}</span>
                    </li>
                  ))}
                </ol>
                <p className="mt-6 text-sm text-muted-foreground">{t('phone.type')}</p>
                {/* Selects as a whole, to send it to somebody. */}
                <p className="text-lg wrap-anywhere tabular-nums select-all">{address}</p>
              </div>
            </div>
          )}
          <div className="max-w-xl">
            <Button type="button" variant="ghost" className="-ml-4" aria-expanded={helping} onClick={() => setHelping(!helping)}>
              {t('phone.help')}
              <ChevronDownIcon aria-hidden className={`transition-transform ${helping ? 'rotate-180' : ''}`} />
            </Button>
            {helping && (
              <ul className="mt-2 list-disc space-y-2 pl-5 text-pretty">
                {CHECKS.map((check) => (
                  <li key={check}>{t(`phone.checks.${check}`)}</li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  )
}
