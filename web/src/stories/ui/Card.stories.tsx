import { EllipsisIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import preview from '#.storybook/preview'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { formatMoney } from '@/lib/format'

const meta = preview.meta({
  title: 'UI/Card',
  component: Card,
  render: function Render() {
    const { i18n } = useTranslation()
    return (
      <Card className="max-w-sm">
        <CardHeader>
          <CardTitle>Car loan</CardTitle>
          <CardDescription>Paid off in March 2028</CardDescription>
          <CardAction>
            <Button variant="ghost" size="icon-sm" aria-label="More">
              <EllipsisIcon />
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="text-2xl font-semibold tabular-nums">{formatMoney(423000, i18n.language)}</CardContent>
        <CardFooter>
          <Button variant="outline">Open</Button>
        </CardFooter>
      </Card>
    )
  },
})

export const Default = meta.story()
