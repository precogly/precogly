import { Fragment, useState, type ComponentType } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { errorMessage } from '@/lib/error-message'
import { usePortfolioItem } from '@/features/portfolio/api/portfolio'
import { ItemDetailsDialog } from '@/features/portfolio/components/ItemDetailsDialog'
import { ItemOverviewTab } from '@/features/portfolio/components/ItemOverviewTab'
import { ItemThreatModelsTab } from '@/features/portfolio/components/ItemThreatModelsTab'
import { ShareDialog } from '@/features/portfolio/components/ShareDialog'
import type { ItemTabProps, PortfolioItem } from '@/features/portfolio/types/portfolio'
import type { LevelsByArea } from '@/features/organization/types/organization'
import { ItemRiskAssessmentsTab } from '@/features/risks/components/ItemRiskAssessmentsTab'
import { ItemVerificationsTab } from '@/features/verifications/components/ItemVerificationsTab'
import { NotFoundNotice } from '@/components/shared/NotFoundNotice'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { ItemReportView } from '@/features/reports/ItemReportView'

interface ItemTab {
  id: string
  label: string
  Content: ComponentType<ItemTabProps>
  /** Without it, everyone who can open the item sees the tab. */
  area?: keyof LevelsByArea
}

const ITEM_TABS: ItemTab[] = [
  { id: 'overview', get label() { return i18n.t('portfolio:itemTabs.overview') }, Content: ItemOverviewTab },
  { id: 'threat-models', get label() { return i18n.t('portfolio:itemTabs.threatModels') }, Content: ItemThreatModelsTab, area: 'threatModels' },
  {
    id: 'risk-assessments',
    get label() {
      return i18n.t('portfolio:itemTabs.riskAssessments')
    },
    Content: ItemRiskAssessmentsTab,
    area: 'riskAssessments',
  },
  {
    id: 'verifications',
    get label() {
      return i18n.t('portfolio:itemTabs.verifications')
    },
    Content: ItemVerificationsTab,
    area: 'verifications',
  },
]

export function PortfolioItemPage() {
  const { itemId, tab, view, rowId } = useParams()
  const { showsRisks } = useWorkspace()
  const numericId = Number(itemId)
  const validId = Number.isInteger(numericId) && numericId > 0 ? numericId : undefined
  const { data: item, isLoading, error } = usePortfolioItem(validId)
  const navigate = useNavigate()

  if (isLoading) return <Skeleton className="h-60 w-full" />

  if (!item) {
    return error ? (
      <p className="py-10 text-center text-muted-foreground">{errorMessage(error)}</p>
    ) : (
      <NotFoundNotice />
    )
  }

  const tabs = ITEM_TABS.filter(({ id, area }) => {
    if (id === 'risk-assessments' && !showsRisks) return false
    return !area || (item.myLevels?.[area] ?? 'invisible') !== 'invisible'
  })

  if (tab === 'report') {
    return (
      <div className="space-y-6">
        <ItemHeader item={item} />
        <ItemReportView key={item.id} itemId={item.id} />
      </div>
    )
  }

  const current = tabs.find((itemTab) => itemTab.id === tab)
  if (!current) {
    return <Navigate to={`/portfolio/${item.id}/overview`} replace />
  }

  return (
    <div className="space-y-6">
      <ItemHeader item={item} />
      <Tabs
        value={current.id}
        activationMode="manual"
        onValueChange={(nextTab) => navigate(`/portfolio/${item.id}/${nextTab}`)}
        className="gap-4"
      >
        <TabsList>
          {tabs.map((itemTab) => (
            <TabsTrigger key={itemTab.id} value={itemTab.id}>
              {itemTab.label}
            </TabsTrigger>
          ))}
        </TabsList>
        {/* Only the open tab: one that is being left would still see the new
            address, and Verifications would send the person back to itself. */}
        <TabsContent key={current.id} value={current.id}>
          <current.Content key={item.id} item={item} view={view} rowId={rowId} />
        </TabsContent>
      </Tabs>
    </div>
  )
}

function ItemHeader({ item }: { item: PortfolioItem }) {
  const { t } = useTranslation('portfolio')
  const [isSharing, setIsSharing] = useState(false)

  return (
    <div className="space-y-2">
      <nav aria-label={t('itemHeader.breadcrumb')} className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
        <Link to="/" className="flex items-center hover:text-foreground">
          <ChevronLeft className="h-4 w-4" />
          {t('itemHeader.portfolio')}
        </Link>
        {item.path?.map((ancestor) => (
          <Fragment key={ancestor.id}>
            <span>/</span>
            {ancestor.canOpen ? (
              <Link to={`/portfolio/${ancestor.id}`} className="hover:text-foreground">
                {ancestor.name}
              </Link>
            ) : (
              <span>{ancestor.name}</span>
            )}
          </Fragment>
        ))}
      </nav>
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">{item.name}</h1>
        <div className="flex gap-2">
          {item.mayShare && (
            <Button variant="outline" onClick={() => setIsSharing(true)}>
              {t('itemHeader.share')}
            </Button>
          )}
          <ItemDetailsDialog item={item} />
          <Button variant="outline" asChild>
            <Link to={`/portfolio/${item.id}/report`}>{t('itemHeader.report')}</Link>
          </Button>
        </div>
      </div>
      {isSharing && <ShareDialog item={item} onClose={() => setIsSharing(false)} />}
    </div>
  )
}
