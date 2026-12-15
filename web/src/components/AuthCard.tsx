import type { ReactNode } from 'react'

import { LanguagePicker } from '@/components/LanguagePicker'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

type Props = { title: string; description: string; children: ReactNode }

/** The centred card of the pages before the login. */
export function AuthCard({ title, description, children }: Props) {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-4 bg-muted/40 p-4">
      <LanguagePicker />
      <Card className="w-full max-w-md">
        <CardHeader>
          <img src="/favicon.svg" alt="" className="mb-2 size-10" />
          <CardTitle>
            <h1 className="text-xl font-semibold">{title}</h1>
          </CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
    </main>
  )
}
