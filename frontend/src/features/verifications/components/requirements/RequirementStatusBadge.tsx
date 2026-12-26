import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { REQUIREMENT_STATUS_LABELS, type RequirementStatus } from '../../types/requirement'

const STATUS_CLASSES: Record<RequirementStatus, string> = {
  met: 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300',
  failing: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
  'not-checked': 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300',
  'no-control': 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  'not-applicable': 'bg-transparent text-muted-foreground',
}

export function RequirementStatusBadge({ status }: { status: RequirementStatus }) {
  return (
    <Badge variant="outline" className={cn('border-transparent', STATUS_CLASSES[status])}>
      {REQUIREMENT_STATUS_LABELS[status]}
    </Badge>
  )
}
