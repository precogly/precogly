import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { SEVERITY_CLASSES, SEVERITY_LABELS, type Severity } from '@/types/severity'
import {
  CONTROL_STATUS_LABELS,
  VERIFICATION_LABELS,
  type ControlStatus,
  type Verification,
} from '@/types/verification'

const VERIFICATION_CLASSES: Record<Verification, string> = {
  verified: 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300',
  failing: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
  'not-checked': 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300',
  'not-applicable': 'bg-transparent text-muted-foreground',
}

export function SeverityBadge({
  severity,
  className,
}: {
  severity: Severity | '' | null | undefined
  className?: string
}) {
  const { t } = useTranslation()
  return (
    <Badge
      variant="outline"
      className={cn(
        'border-transparent',
        severity ? SEVERITY_CLASSES[severity] : 'bg-muted text-muted-foreground',
        className
      )}
    >
      {severity ? SEVERITY_LABELS[severity] : t('severityBadge.notRated')}
    </Badge>
  )
}

export function VerificationBadge({ verification }: { verification: Verification }) {
  return (
    <Badge variant="outline" className={cn('border-transparent', VERIFICATION_CLASSES[verification])}>
      {VERIFICATION_LABELS[verification]}
    </Badge>
  )
}

export function ControlStatusBadge({ status }: { status: ControlStatus }) {
  return <Badge variant="secondary">{CONTROL_STATUS_LABELS[status]}</Badge>
}
