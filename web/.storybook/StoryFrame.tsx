import { QueryClientProvider } from '@tanstack/react-query'
import { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider } from '@tanstack/react-router'
import { ThemeProvider, useTheme } from 'next-themes'
import { type ReactNode, useLayoutEffect, useState } from 'react'

import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { Theme } from '@/api/session'
import { type Language, setLanguage } from '@/lib/i18n'
import { queryClient } from '@/lib/query'

type Props = { language: Language; theme: Theme; path: string; children: ReactNode }

/** Everything main.tsx puts around the app, plus the choices of the Storybook toolbar. */
export function StoryFrame({ language, theme, path, children }: Props) {
  // Gives links something to point at. Pages bring the app's real router (see PageStory).
  const [router] = useState(() =>
    createRouter({ routeTree: createRootRoute(), history: createMemoryHistory({ initialEntries: [path] }) }),
  )
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider attribute="class" storageKey="moneta.theme" disableTransitionOnChange>
        <TooltipProvider>
          <RouterContextProvider router={router as never}>
            <FollowToolbar language={language} theme={theme} />
            {children}
          </RouterContextProvider>
          <Toaster mobileOffset={{ bottom: 96 }} />
        </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>
  )
}

function FollowToolbar({ language, theme }: Pick<Props, 'language' | 'theme'>) {
  const { setTheme } = useTheme()
  useLayoutEffect(() => setLanguage(language), [language])
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => setTheme(theme), [theme])
  return null
}
