import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { THREAT_STATUS_LABELS, type ThreatStatus } from '@/features/threat-models/types/threat'

const STATUS_CLASSES: Record<ThreatStatus, string> = {
  exposed: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300',
  'being-addressed': 'bg-yellow-100 text-yellow-700 dark:bg-yellow-950 dark:text-yellow-300',
  mitigated: 'bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300',
}

/** Worked out from the threat's controls. */
export function ThreatStatusBadge({ status }: { status: ThreatStatus }) {
  return (
    <Badge variant="outline" className={cn('shrink-0 border-transparent', STATUS_CLASSES[status])}>
      {THREAT_STATUS_LABELS[status]}
    </Badge>
  )
}
