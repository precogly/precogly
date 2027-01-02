/**
 * One row of the analysis tree (plan 11.3): System, blueprint, zone,
 * component, flow, boundary, or a Flows or Boundaries group. Counts come
 * from the tree builder, where each scenario counts once per level. A parent
 * whose subtree holds threats that are not its own prints the count as
 * "own + beneath", so "(0 + 22)" does not read as 22 threats on the row.
 */

import { createElement } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Boxes,
  Building2,
  ChevronRight,
  Cog,
  Database,
  Layers,
  MoveRight,
  Shield,
  SquareDashed,
  Trash2,
  User,
} from 'lucide-react'
import { DetailsButton } from '@/components/shared/CardButtons'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { ZONE_TYPES } from '@/types/domain'
import { hasDetails, type AnalysisTreeNode } from './hierarchy-utils'
import { isSameSelection, type AnalysisSelection } from './analysis-selection'
import { ComponentDataAssetsDisplay } from './ComponentDataAssetsDisplay'
import { DataFlowAssetsDisplay } from './DataFlowAssetsDisplay'

const COMPONENT_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  process: Cog,
  datastore: Database,
  external_human_actor: User,
  external_system_actor: Building2,
}

function rowIcon(node: AnalysisTreeNode): React.ComponentType<{ className?: string }> {
  switch (node.kind) {
    case 'system':
      return Boxes
    case 'blueprint':
      return Layers
    case 'zone':
      return Shield
    case 'flow':
    case 'flowsGroup':
      return MoveRight
    case 'boundary':
    case 'boundariesGroup':
      return SquareDashed
    default:
      return COMPONENT_ICONS[node.category ?? ''] ?? Cog
  }
}

function zoneTypeLabel(node: AnalysisTreeNode): string | null {
  if (node.kind !== 'zone') return null
  return ZONE_TYPES.find((entry) => entry.value === node.zoneType)?.label ?? null
}

interface AnalysisTreeItemProps {
  node: AnalysisTreeNode
  selection: AnalysisSelection | null
  collapsedKeys: Set<string>
  onSelect: (selection: AnalysisSelection) => void
  onToggleCollapsed: (key: string) => void
  /** Without it the tree is read-only. */
  onRequestDeleteComponent?: (component: { id: number; name: string }) => void
  /** Opens the details of the selected component, zone or flow. */
  onOpenDetails: () => void
}

export function AnalysisTreeItem({
  node,
  selection,
  collapsedKeys,
  onSelect,
  onToggleCollapsed,
  onRequestDeleteComponent,
  onOpenDetails,
}: AnalysisTreeItemProps) {
  const { t } = useTranslation(['dfd-editor', 'common'])
  const isGroup = node.selection === null
  const isSelected = !isGroup && isSameSelection(node.selection, selection)
  const hasChildren = node.children.length > 0
  const isCollapsed = collapsedKeys.has(node.key)
  const { counts } = node
  const typeLabel = zoneTypeLabel(node)
  const ownCount = node.directThreatIds.size
  const beneathCount = counts.total - ownCount
  // A group row (Flows, Boundaries) can hold nothing of its own, so it keeps the plain total.
  const splitsCount = hasChildren && !isGroup && beneathCount > 0
  const countText = splitsCount
    ? t('analysisTreeItem.threatsHereAndInside', { ownCount, beneathCount })
    : t('analysisTreeItem.threats', { count: counts.total })

  const select = () => {
    if (node.selection) onSelect(node.selection)
    else if (hasChildren) onToggleCollapsed(node.key)
  }

  return (
    <>
      <div
        role="button"
        tabIndex={0}
        data-tree-key={node.key}
        onClick={select}
        onKeyDown={(event) => {
          // A button inside the row has its own Enter and Space.
          if (event.target !== event.currentTarget) return
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            select()
          }
        }}
        className={cn(
          'group w-full cursor-pointer rounded-md p-1.5 text-left transition-colors',
          isSelected ? 'bg-muted' : 'hover:bg-muted/50',
          isGroup && 'mt-1'
        )}
        style={{ paddingLeft: `${6 + node.depth * 14}px` }}
      >
        <div className="flex items-center justify-between gap-1">
          <div className="flex min-w-0 items-center gap-1.5">
            {hasChildren ? (
              <button
                type="button"
                className="shrink-0 rounded p-0.5 transition-colors hover:bg-slate-200 dark:hover:bg-accent"
                onClick={(event) => {
                  event.stopPropagation()
                  onToggleCollapsed(node.key)
                }}
                aria-label={isCollapsed ? t('analysisTreeItem.expand', { label: node.label }) : t('analysisTreeItem.collapse', { label: node.label })}
              >
                <ChevronRight
                  className={cn('h-3 w-3 text-muted-foreground transition-transform', !isCollapsed && 'rotate-90')}
                />
              </button>
            ) : (
              <span className="w-4 shrink-0" />
            )}
            {createElement(rowIcon(node), { className: 'h-4 w-4 shrink-0 text-muted-foreground' })}
            <div className="min-w-0">
              <div className={cn('truncate text-sm', isGroup ? 'text-xs font-medium text-muted-foreground' : 'font-medium')}>
                {node.label}
                {typeLabel && (
                  <Badge variant="outline" className="ml-1.5 px-1 py-0 text-[10px] font-normal">
                    {typeLabel}
                  </Badge>
                )}
              </div>
              {(node.secondaryLabel || (node.kind === 'zone' && node.trustLevel != null)) && (
                <div className="truncate text-xs text-muted-foreground">
                  {node.secondaryLabel}
                  {node.kind === 'zone' && node.trustLevel != null && t('analysisTreeItem.trustLevel', { trustLevel: node.trustLevel })}
                </div>
              )}
            </div>
          </div>
          <div className="ml-1 flex shrink-0 items-center gap-1">
            {onRequestDeleteComponent && node.kind === 'component' && node.backendId !== undefined && node.isAnalysisOnly && (
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100 touch:opacity-100"
                onClick={(event) => {
                  event.stopPropagation()
                  onRequestDeleteComponent({ id: node.backendId!, name: node.label })
                }}
                aria-label={t('analysisTreeItem.delete', { label: node.label })}
                title={t('analysisTreeItem.deleteComponent')}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
            {onRequestDeleteComponent && node.kind === 'component' && node.backendId !== undefined && !node.isAnalysisOnly && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="opacity-0 transition-opacity group-hover:opacity-100 touch:opacity-100">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="pointer-events-none h-7 w-7 text-muted-foreground opacity-50"
                      disabled
                      aria-label={t('analysisTreeItem.cannotDelete', { label: node.label })}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipContent side="left">
                  {t('analysisTreeItem.thisComponentIsOnADiagram')}
                </TooltipContent>
              </Tooltip>
            )}
            {counts.exposed > 0 ? (
              <Badge variant="outline" className="shrink-0 bg-red-100 text-xs text-red-700 dark:bg-red-950 dark:text-red-300">
                {t('analysisTreeItem.exposed', { exposed: counts.exposed })}
              </Badge>
            ) : counts.beingAddressed > 0 ? (
              <Badge variant="outline" className="shrink-0 bg-yellow-100 text-xs text-yellow-700 dark:bg-yellow-950 dark:text-yellow-300">
                {t('analysisTreeItem.beingAddressed', { beingAddressed: counts.beingAddressed })}
              </Badge>
            ) : null}
            {counts.total > 0 && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="text-xs tabular-nums text-muted-foreground" data-testid="tree-count">
                    {splitsCount ? `(${ownCount} + ${beneathCount})` : `(${counts.total})`}
                  </span>
                </TooltipTrigger>
                <TooltipContent>{countText}</TooltipContent>
              </Tooltip>
            )}
          </div>
        </div>
        {isSelected && hasDetails(node) && (
          <div className="flex justify-end">
            <DetailsButton
              onClick={(event) => {
                event.stopPropagation()
                onOpenDetails()
              }}
            />
          </div>
        )}
      </div>
      {isSelected && node.kind === 'component' && <ComponentDataAssetsDisplay componentId={node.backendId} />}
      {isSelected && node.kind === 'flow' && <DataFlowAssetsDisplay dataFlowId={node.backendId} />}
      {hasChildren &&
        !isCollapsed &&
        node.children.map((child) => (
          <AnalysisTreeItem
            key={child.key}
            node={child}
            selection={selection}
            collapsedKeys={collapsedKeys}
            onSelect={onSelect}
            onToggleCollapsed={onToggleCollapsed}
            onRequestDeleteComponent={onRequestDeleteComponent}
            onOpenDetails={onOpenDetails}
          />
        ))}
    </>
  )
}
