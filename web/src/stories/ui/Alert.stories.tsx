import { InfoIcon, TriangleAlertIcon } from 'lucide-react'

import preview from '#.storybook/preview'
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'

const meta = preview.meta({ title: 'UI/Alert', component: Alert })

export const Default = meta.story({
  render: () => (
    <Alert>
      <InfoIcon />
      <AlertTitle>12 transactions have no category</AlertTitle>
      <AlertDescription>Choose a category once and Moneta remembers it for the next time.</AlertDescription>
    </Alert>
  ),
})

export const Destructive = meta.story({
  render: () => (
    <Alert variant="destructive">
      <TriangleAlertIcon />
      <AlertTitle>The file could not be read</AlertTitle>
      <AlertDescription>Download the statement from your bank again and choose the new file.</AlertDescription>
    </Alert>
  ),
})

export const WithAction = meta.story({
  render: () => (
    <Alert>
      <InfoIcon />
      <AlertTitle>37 transactions updated</AlertTitle>
      <AlertAction>
        <Button size="xs" variant="outline">
          Undo
        </Button>
      </AlertAction>
    </Alert>
  ),
})
