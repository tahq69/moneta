import { useRouter } from '@tanstack/react-router'
import { useState } from 'react'

import { useMarkNewsSeen, useNews } from '@/api/computer'
import { WhatsNewSheet } from '@/components/WhatsNewSheet'

/** After an update: what the new version brought, once for each person. Closing it is enough to have seen it. */
export function NewsNotice() {
  const router = useRouter()
  const { data } = useNews()
  const seen = useMarkNewsSeen()
  const [closed, setClosed] = useState(false)
  if (!data?.unseen) return null

  const close = () => {
    setClosed(true)
    seen.mutate()
  }
  return (
    <WhatsNewSheet
      open={!closed}
      updated
      releases={data.releases.slice(0, data.unseen)}
      onClose={close}
      onOpen={(page) => {
        close()
        router.history.push(page)
      }}
    />
  )
}
