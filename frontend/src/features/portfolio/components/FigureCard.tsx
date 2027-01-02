import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

export function FigureCard({
  title,
  value,
  detail,
  to,
}: {
  title: string
  value: ReactNode
  detail?: ReactNode
  to?: string
}) {
  const card = (
    <Card className={to ? 'h-full transition-colors hover:bg-muted/50' : 'h-full'}>
      <CardHeader>
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-2xl font-bold">{value}</p>
        {detail && <p className="text-sm text-muted-foreground">{detail}</p>}
      </CardContent>
    </Card>
  )
  return to ? <Link to={to}>{card}</Link> : card
}
