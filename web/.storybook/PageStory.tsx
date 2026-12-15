import { createMemoryHistory } from '@tanstack/react-router'
import { useState } from 'react'

import App from '@/App'
import { createAppRouter } from '@/router'

/** The whole app, opened at `path`. Links work, and the fake API answers. */
export function PageStory({ path }: { path: string }) {
  const [router] = useState(() => createAppRouter(createMemoryHistory({ initialEntries: [path] })))
  return <App router={router} />
}
