import type { ReactNode } from 'react'

import { LanguagePicker } from '@/components/LanguagePicker'
import { Panel } from '@/components/Panel'

type Props = { title: string; description: string; children: ReactNode }

/** The centred panel of the pages before the login. */
export function AuthCard({ title, description, children }: Props) {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-5 px-4 py-8">
      <LanguagePicker />
      <Panel className="w-full max-w-md">
        <img src="/favicon.svg" alt="" className="size-12" />
        <h1 className="mt-5 text-3xl font-medium tracking-tight text-balance">{title}</h1>
        <p className="mt-1 mb-7 text-muted-foreground">{description}</p>
        {children}
      </Panel>
    </main>
  )
}
