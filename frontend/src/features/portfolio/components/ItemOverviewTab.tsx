import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
import { Link } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { errorMessage } from '@/lib/error-message'
import { useItemOverview } from '@/features/portfolio/api/figures'
import {
  ControlsCard,
  RequirementsCard,
  ThreatsCard,
} from '@/features/portfolio/components/figure-cards'
import { CHILD_ITEM_COLUMNS } from '@/features/portfolio/components/item-table-columns'
import { ItemTable } from '@/features/portfolio/components/ItemTable'
import {
  criticalityLabel,
  dataHandledLabel,
  itemTypeLabel,
  ownerLabel,
} from '@/features/portfolio/lib/item-display'
import type { ItemOverview, NeedsAttention } from '@/features/portfolio/types/figures'
import { LIFECYCLE_LABELS, type PortfolioItem } from '@/features/portfolio/types/portfolio'

export function ItemOverviewTab({ item }: { item: PortfolioItem }) {
  const { t } = useTranslation(['portfolio', 'common'])
  const { data: overview, isLoading, error } = useItemOverview(item.id)
  const owner = ownerLabel(item)

  const facts = [
    { label: t('common:type'), value: itemTypeLabel(item) },
    { label: t('itemOverviewTab.criticality'), value: criticalityLabel(item) },
    {
      label: t('itemOverviewTab.lifecycle'),
      value: item.lifecycleState ? LIFECYCLE_LABELS[item.lifecycleState] : '-',
    },
    ...(item.version ? [{ label: t('itemOverviewTab.version'), value: item.version }] : []),
    ...(item.placedOnMarketOn
      ? [{ label: t('itemOverviewTab.dateOfPlacingOnTheMarket'), value: item.placedOnMarketOn }]
      : []),
    ...(item.supportEndsOn
      ? [{ label: t('itemOverviewTab.endOfSupportDate'), value: item.supportEndsOn }]
      : []),
    {
      label: t('common:owner'),
      value: owner === '-' ? owner : `${owner} (${item.owningOrgUnitName})`,
    },
    { label: t('itemOverviewTab.dataHandled'), value: dataHandledLabel(item) },
  ]

  return (
    <div className="space-y-6">
      <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
        {facts.map((fact) => (
          <div key={fact.label} className="flex gap-2">
            <dt className="text-muted-foreground">{fact.label}</dt>
            <dd className="font-medium">{fact.value}</dd>
          </div>
        ))}
      </dl>

      {isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : !overview ? (
        <p className="text-sm text-destructive">{errorMessage(error)}</p>
      ) : (
        <OverviewContent item={item} overview={overview} />
      )}
    </div>
  )
}

function OverviewContent({ item, overview }: { item: PortfolioItem; overview: ItemOverview }) {
  const { t } = useTranslation('portfolio')
  const { total } = overview.figures
  const seesNothing = !total.threats && !total.controls && !total.requirements
  const withWork = overview.children.filter(
    ({ figures }) => figures.hasOwnWork || figures.childrenWithWork > 0
  )
  const includes =
    withWork.length === 0
      ? undefined
      : t('overviewContent.inclChildItems', { count: withWork.length, name: withWork[0].name })
  const children = overview.children.map((child) => ({ ...child, parent: item.id }))

  return (
    <>
      {seesNothing ? (
        <p className="text-sm text-muted-foreground">
          {t('overviewContent.youCanOpenThisItemBut')}
        </p>
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          <ThreatsCard figures={total} note={includes} to={`/portfolio/${item.id}/threat-models`} />
          <ControlsCard figures={total} to={`/portfolio/${item.id}/verifications/controls`} />
          <RequirementsCard
            figures={total}
            to={`/portfolio/${item.id}/verifications/requirements`}
          />
        </div>
      )}

      {!seesNothing && (
        <NeedsAttentionCard itemId={item.id} rows={overview.needsAttention} />
      )}

      {children.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{t('overviewContent.childItems', { count: children.length })}</CardTitle>
          </CardHeader>
          <CardContent>
            <ItemTable items={children} columns={CHILD_ITEM_COLUMNS} />
          </CardContent>
        </Card>
      )}
    </>
  )
}

const KIND_LABELS: Record<NeedsAttention['kind'], string> = {
  get failing() {
    return i18n.t('portfolio:kindLabels.failing')
  },
  get review() {
    return i18n.t('portfolio:kindLabels.review')
  },
  get 'no-longer-inherited'() {
    return i18n.t('portfolio:kindLabels.noLongerInherited')
  },
  get 'not-checked'() {
    return i18n.t('portfolio:kindLabels.notChecked')
  },
}

function actionLabel({ kind, link }: NeedsAttention) {
  if (kind === 'review') return i18n.t('portfolio:itemOverviewTab.review')
  if (link.startsWith('/controls/')) return i18n.t('portfolio:itemOverviewTab.openControl')
  if (link.includes('/requirements/')) return i18n.t('portfolio:itemOverviewTab.openRequirement')
  return i18n.t('portfolio:itemOverviewTab.open')
}

function NeedsAttentionCard({ itemId, rows }: { itemId: number; rows: NeedsAttention[] }) {
  const { t } = useTranslation('portfolio')
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('needsAttentionCard.needsAttention', { count: rows.length })}</CardTitle>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('needsAttentionCard.nothingNeedsAttention')}</p>
        ) : (
          <ul className="divide-y">
            {rows.map((row, index) => (
              <li key={index} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <Badge variant={row.kind === 'failing' ? 'destructive' : 'secondary'}>
                  {KIND_LABELS[row.kind]}
                </Badge>
                <span className="flex-1">
                  {row.message}
                  {row.item !== itemId && (
                    <span className="text-muted-foreground"> · {row.itemName}</span>
                  )}
                </span>
                <Link to={row.link} className="font-medium underline">
                  {actionLabel(row)}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
