/**
 * /threat-models/{id}/… : overview, threat-analysis/{view}, threats/{T7},
 * components/{318}, reports, versions/{3} and versions/review.
 */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { NotFoundNotice } from '@/components/shared/NotFoundNotice'
import { ReportView } from '@/features/reports/ReportView'
import { ThreatAnalysisTab } from '@/features/threat-models/components/analysis/ThreatAnalysisTab'
import { OverviewTab } from '@/features/threat-models/components/OverviewTab'
import { ReviewPage } from '@/features/threat-models/components/versions/ReviewPage'
import { VersionPage } from '@/features/threat-models/components/versions/VersionPage'
import { DetailsDialog } from '@/features/threat-models/components/workspace/DetailsDialog'
import { ModelHeader } from '@/features/threat-models/components/workspace/ModelHeader'
import { RetiredBanner } from '@/features/threat-models/components/workspace/RetiredBanner'
import { useModelOverview, useThreatModel } from '@/features/threat-models/api/threat-models'
import { readModelRoute, type ModelRoute } from '@/features/threat-models/lib/model-tabs'
import type { ThreatModel } from '@/features/threat-models/types/core'

export function ThreatModelDetail() {
  const { id, tab, view } = useParams<{ id: string; tab?: string; view?: string }>()
  const location = useLocation()
  const { data: threatModel, isLoading } = useThreatModel(id!)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const route = readModelRoute(tab, view)

  if ('redirect' in route) {
    // The state carries what was selected on the diagram.
    return (
      <Navigate
        to={{ pathname: `/threat-models/${id}/${route.redirect}`, search: location.search }}
        state={location.state}
        replace
      />
    )
  }
  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }
  if (!threatModel) return <NotFoundNotice />

  const retired = !!threatModel.retiredAt
  const writes = threatModel.myLevel === 'write' || threatModel.myLevel === 'approve'
  const canEdit = writes && !retired
  const canApprove = threatModel.myLevel === 'approve'
  const version = route.page === 'version' ? route.version : undefined

  // 45px: the navbar is h-11 plus its 1px bottom border.
  return (
    <div className="flex h-[calc(100vh-45px)] flex-col">
      {retired && <RetiredBanner threatModel={threatModel} canBringBack={writes} />}
      <ModelHeader
        threatModel={threatModel}
        version={version}
        canEdit={canEdit}
        canApprove={canApprove}
        onOpenDetails={() => setDetailsOpen(true)}
      />
      {route.page === 'version' ? (
        <div className="min-h-0 flex-1 overflow-auto p-6">
          {route.version === 'review' ? (
            <ReviewPage threatModel={threatModel} canApprove={canApprove && !retired} />
          ) : (
            <VersionPage
              key={route.version}
              threatModelId={threatModel.id}
              versionNumber={route.version}
              canApprove={canApprove}
            />
          )}
        </div>
      ) : (
        <ModelTabs
          threatModel={threatModel}
          route={route}
          canEdit={canEdit}
          onOpenDetails={() => setDetailsOpen(true)}
        />
      )}
      {detailsOpen && (
        <DetailsDialog threatModel={threatModel} canEdit={canEdit} onClose={() => setDetailsOpen(false)} />
      )}
    </div>
  )
}

const TAB_CLASS =
  'h-12 px-4 rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none gap-2'

function ModelTabs({
  threatModel,
  route,
  canEdit,
  onOpenDetails,
}: {
  threatModel: ThreatModel
  route: Exclude<ModelRoute, { redirect: string } | { page: 'version' }>
  canEdit: boolean
  onOpenDetails: () => void
}) {
  const { t } = useTranslation('threat-models')
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const { data: overview } = useModelOverview(threatModel.id)
  const askedVersion = searchParams.get('version')
  const reportVersion =
    askedVersion === 'review' ? 'review' : Number(askedVersion) > 0 ? Number(askedVersion) : undefined

  return (
    // Manual activation: automatic would push two history entries per click.
    <Tabs
      value={route.page}
      onValueChange={(next) =>
        navigate({ pathname: `/threat-models/${threatModel.id}/${next}`, search: location.search })
      }
      activationMode="manual"
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="border-b bg-muted/30 px-6">
        <TabsList className="h-12 gap-4 bg-transparent p-0">
          <TabsTrigger value="overview" className={TAB_CLASS}>
            {t('modelTabs.overview')}
          </TabsTrigger>
          <TabsTrigger value="threat-analysis" className={TAB_CLASS}>
            {t('modelTabs.threatAnalysis')}
            {overview && (
              <span className="text-xs text-muted-foreground">{overview.threatCounts.total}</span>
            )}
          </TabsTrigger>
          <TabsTrigger value="reports" className={TAB_CLASS}>
            {t('modelTabs.reports')}
          </TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="overview" className="m-0 flex-1 overflow-auto p-6">
        <OverviewTab threatModel={threatModel} canEdit={canEdit} onOpenDetails={onOpenDetails} />
      </TabsContent>
      <TabsContent value="threat-analysis" className="m-0 flex min-h-0 flex-1 flex-col">
        {route.page === 'threat-analysis' && (
          <ThreatAnalysisTab
            threatModel={threatModel}
            canEdit={canEdit}
            view={route.view}
            selection={route.selection}
          />
        )}
      </TabsContent>
      <TabsContent value="reports" className="m-0 flex flex-1 flex-col overflow-hidden">
        <ReportView threatModelId={Number(threatModel.id)} versionNumber={reportVersion} />
      </TabsContent>
    </Tabs>
  )
}
