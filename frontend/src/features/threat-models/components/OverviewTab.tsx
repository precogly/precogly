/** Only status and actions. Everything descriptive sits behind Details. */

import { useTranslation } from 'react-i18next'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ListState } from '@/features/organization/components/ListState'
import { useModelOverview } from '@/features/threat-models/api/threat-models'
import { CompletionStatusCard } from '@/features/threat-models/components/workspace/ProgressChecklist'
import { DiagramCard } from '@/features/threat-models/components/workspace/DiagramCard'
import {
  NeedsAttentionCard,
  StatusCard,
  ThreatCountsCard,
} from '@/features/threat-models/components/workspace/StatusCards'
import type { ThreatModel } from '@/features/threat-models/types/core'

export function OverviewTab({
  threatModel,
  canEdit,
  onOpenDetails,
}: {
  threatModel: ThreatModel
  canEdit: boolean
  onOpenDetails: () => void
}) {
  const { t } = useTranslation('threat-models')
  const { data: overview, error } = useModelOverview(threatModel.id)

  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-2">
        <DiagramCard
          threatModel={threatModel}
          canEdit={canEdit}
          onOpenDetails={onOpenDetails}
        />
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">{t('overviewTab.completionStatus')}</CardTitle>
            <p className="text-xs text-muted-foreground">{t('overviewTab.didWeDoAGoodJob')}</p>
          </CardHeader>
          <CardContent>
            {overview ? (
              <CompletionStatusCard completionStatus={overview.completionStatus} />
            ) : (
              <ListState error={error} />
            )}
          </CardContent>
        </Card>
      </div>
      <StatusCard threatModel={threatModel} />
      {overview && (
        <>
          <ThreatCountsCard counts={overview.threatCounts} />
          <NeedsAttentionCard
            threatModelId={threatModel.id}
            checks={overview.needsAttention}
            onOpenDetails={onOpenDetails}
          />
        </>
      )}
    </div>
  )
}
