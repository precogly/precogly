import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, CheckCircle2, Circle } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Progress } from '@/components/ui/progress'
import { ScrollArea } from '@/components/ui/scroll-area'
import { cn } from '@/lib/utils'
import type {
  CompletionStatus,
  CoverageItem,
  QualitySignal,
  SystemDefinitionItem,
} from '../../types/completion'

interface CompletionStatusCardProps {
  completionStatus?: CompletionStatus
}

export function CompletionStatusCard({ completionStatus }: CompletionStatusCardProps) {
  const { t } = useTranslation('threat-models')
  const [crossCheckOpen, setCrossCheckOpen] = useState(false)

  if (!completionStatus) {
    return <p className="text-sm text-muted-foreground">{t('completionStatusCard.noCompletionDataYet')}</p>
  }

  return (
    <div className="space-y-4">
      {/* Two-column grid: System Definition + Coverage */}
      <div className="grid grid-cols-2 gap-x-8">
        {/* Left: System Definition */}
        <div>
          <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
            {t('completionStatusCard.systemDefinition')}
          </h4>
          <div className="space-y-2">
            {completionStatus.systemDefinition.map((item) => (
              <SystemDefinitionRow key={item.id} item={item} />
            ))}
          </div>
        </div>

        {/* Right: Coverage */}
        <div>
          <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
            {t('completionStatusCard.coverage')}
          </h4>
          <div className="space-y-3">
            {completionStatus.coverage.map((item) => (
              <CoverageRow key={item.id} item={item} />
            ))}
          </div>
        </div>
      </div>

      {/* Pack Cross-Check Summary */}
      {completionStatus.qualitySignals.length > 0 && (
        <>
          <PackCrossCheckSummary
            signals={completionStatus.qualitySignals}
            onViewDetails={() => setCrossCheckOpen(true)}
          />
          <PackCrossCheckModal
            open={crossCheckOpen}
            onOpenChange={setCrossCheckOpen}
            signals={completionStatus.qualitySignals}
          />
        </>
      )}
    </div>
  )
}

function SystemDefinitionRow({ item }: { item: SystemDefinitionItem }) {
  return (
    <div className="flex items-center gap-2">
      {item.checked ? (
        <CheckCircle2 className="h-4 w-4 text-green-500 shrink-0 dark:text-green-400" />
      ) : (
        <Circle className="h-4 w-4 text-muted-foreground shrink-0" />
      )}
      <span className={cn('text-sm flex-1', !item.checked && 'text-muted-foreground')}>
        {item.label}
      </span>
      <Badge variant="secondary" className="text-xs">
        {item.countLabel}
      </Badge>
    </div>
  )
}

function CoverageRow({ item }: { item: CoverageItem }) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <span className="text-sm text-muted-foreground">{item.label}</span>
        <span className="text-xs font-medium tabular-nums">
          {item.numerator}/{item.denominator}
        </span>
      </div>
      <Progress value={item.percentage} />
    </div>
  )
}

function PackCrossCheckSummary({
  signals,
  onViewDetails,
}: {
  signals: QualitySignal[]
  onViewDetails: () => void
}) {
  const { t } = useTranslation('threat-models')
  const flaggedCount = signals.reduce(
    (count, s) => count + (s.status === 'warning' ? s.flaggedItems.length : 0),
    0,
  )

  return (
    <div className="border-t pt-3 flex items-center justify-between">
      <div className="flex items-center gap-2">
        {flaggedCount === 0 ? (
          <>
            <CheckCircle2 className="h-4 w-4 text-green-500 shrink-0 dark:text-green-400" />
            <span className="text-sm text-green-700 dark:text-green-300">{t('packCrossCheckSummary.allEntriesMatchTheItemsLibrary')}</span>
          </>
        ) : (
          <>
            <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0 dark:text-amber-400" />
            <span className="text-sm text-amber-700 dark:text-amber-300">
              {t('packCrossCheckSummary.itemsFlagged', { count: flaggedCount })}
            </span>
          </>
        )}
      </div>
      <Button variant="ghost" size="sm" onClick={onViewDetails}>
        {t('packCrossCheckSummary.viewDetails')}
      </Button>
    </div>
  )
}

function PackCrossCheckModal({
  open,
  onOpenChange,
  signals,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  signals: QualitySignal[]
}) {
  const { t } = useTranslation('threat-models')
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('packCrossCheckModal.packCrossCheck')}</DialogTitle>
          <DialogDescription>
            {t('packCrossCheckModal.entriesCrossCheckedAgainstTheItems')}
          </DialogDescription>
        </DialogHeader>
        <ScrollArea className="max-h-[60vh]">
          <div className="space-y-3">
            {signals.map((signal) => (
              <QualitySignalRow key={signal.id} signal={signal} />
            ))}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  )
}

function QualitySignalRow({ signal }: { signal: QualitySignal }) {
  const { t } = useTranslation('threat-models')
  const isOk = signal.status === 'ok'

  return (
    <div>
      <div className="flex items-center gap-2">
        {isOk ? (
          <CheckCircle2 className="h-4 w-4 text-green-500 shrink-0 dark:text-green-400" />
        ) : (
          <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0 dark:text-amber-400" />
        )}
        <span className={cn('text-sm', isOk ? 'text-green-700 dark:text-green-300' : 'text-amber-700 dark:text-amber-300')}>
          {isOk ? signal.okLabel : signal.warningLabel}
        </span>
      </div>
      {!isOk && signal.flaggedItems.length > 0 && (
        <ul className="ml-6 mt-1 space-y-0.5">
          {signal.flaggedItems.slice(0, 5).map((flaggedItem) => (
            <li key={flaggedItem.id} className="text-xs text-muted-foreground">
              <span className="font-medium">{flaggedItem.name}</span>
              {flaggedItem.detail && <span>: {flaggedItem.detail}</span>}
            </li>
          ))}
          {signal.flaggedItems.length > 5 && (
            <li className="text-xs text-muted-foreground italic">
              {t('qualitySignalRow.more', { count: signal.flaggedItems.length - 5 })}
            </li>
          )}
        </ul>
      )}
    </div>
  )
}
