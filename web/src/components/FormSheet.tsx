import { XIcon } from 'lucide-react'
import { type FormEvent, type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { FormError } from '@/components/FormError'
import { SubmitButton } from '@/components/SubmitButton'
import { Button } from '@/components/ui/button'
import { FieldGroup } from '@/components/ui/field'
import { Sheet, SheetClose, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { SheetElement } from '@/lib/sheet'
import { usePhone } from '@/lib/usePhone'

type Props = { open: boolean; onClose: () => void; title: string; children: ReactNode }

/** Slides in over the page: from the right, and from the bottom on phones. Holds one SheetForm. */
export function FormSheet({ open, onClose, title, children }: Props) {
  const { t } = useTranslation()
  const phone = usePhone()
  const [element, setElement] = useState<HTMLElement | null>(null)

  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent
        ref={setElement}
        side={phone ? 'bottom' : 'right'}
        showCloseButton={false}
        aria-describedby={undefined}
        // To the sheet and not to its close button. A field with autoFocus still gets it.
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          ;(e.currentTarget as HTMLElement).focus()
        }}
        className="gap-0 border-0! outline-none text-base data-[side=bottom]:max-h-[92svh] data-[side=bottom]:rounded-t-3xl data-[side=right]:inset-y-3 data-[side=right]:right-3 data-[side=right]:h-auto data-[side=right]:w-[28rem] data-[side=right]:rounded-3xl data-[side=right]:sm:max-w-none"
      >
        <div className="flex items-center gap-3 py-4 pr-4 pl-5 md:pl-7">
          <SheetTitle className="flex-1 text-xl tracking-tight">{title}</SheetTitle>
          <SheetClose asChild>
            <Button variant="ghost" size="icon" aria-label={t('common.close')}>
              <XIcon className="size-5" />
            </Button>
          </SheetClose>
        </div>
        <SheetElement value={element}>{children}</SheetElement>
      </SheetContent>
    </Sheet>
  )
}

type FormProps = {
  /** Saves. A rejected promise keeps the sheet open and shows the message of the error. */
  onSubmit: () => Promise<unknown>
  submit: string
  /** Another way to save, beside the first one. */
  second?: { label: string; onSubmit: () => Promise<unknown> }
  /** Under the fields: what else can be done, such as archiving. */
  more?: ReactNode
  children: ReactNode
}

export function SheetForm({ onSubmit, submit, second, more, children }: FormProps) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()

  function send(e: FormEvent) {
    e.preventDefault()
    e.stopPropagation() // a form around the sheet (the wizard) must not see it
    void run(onSubmit)
  }

  async function run(save: () => Promise<unknown>) {
    setPending(true)
    setError(undefined)
    try {
      await save()
    } catch (problem) {
      setError((problem as Error).message)
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={send} className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-1 pb-6 md:px-7">
        <FieldGroup>{children}</FieldGroup>
        {more}
      </div>
      <div className="flex flex-col gap-3 border-t px-5 py-4 md:px-7">
        <FormError message={error} />
        <div className="flex flex-col gap-2 md:flex-row">
          <SubmitButton pending={pending}>{submit}</SubmitButton>
          {second && (
            <Button type="button" variant="secondary" disabled={pending} onClick={() => void run(second.onSubmit)}>
              {second.label}
            </Button>
          )}
        </div>
      </div>
    </form>
  )
}
