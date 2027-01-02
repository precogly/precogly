import { Fragment, useState, useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
import type { XYPosition } from '@xyflow/react'
import { User, Server, Cog, Database, Shield, Box, StickyNote, Table, ChevronRight, ChevronDown, Search, X, Package, ShieldCheck, ArrowUp } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import type { DiagramNodeType } from '../../types'
import type { DFDNotationStyle } from '../../types/notation'
import { useGroupedComponentLibrary, categoryToNodeType } from '../../api/component-library'
import type { ComponentLibraryItem } from '../../api/component-library'
import { useCreateNode, type CreateNodeOptions } from '../../hooks/useCreateNode'
import { SvgIcon } from '../SvgIcon'
import { TableGridPicker } from './TableGridPicker'

interface ComponentPanelProps {
  threatModelId?: string
  onClose: () => void
  connectionMode?: boolean
  onConnectionModeChange?: (enabled: boolean) => void
  boundaryMode?: boolean
  onBoundaryModeChange?: (enabled: boolean) => void
  getCanvasCenterPosition?: () => XYPosition
  notationStyle?: DFDNotationStyle
}

interface DfdTypeItem {
  type: DiagramNodeType
  label: string
  icon: React.ComponentType<{ className?: string }>
  color: string
}

const dfdTypes: DfdTypeItem[] = [
  { type: 'humanActor', get label() { return i18n.t('dfd-editor:dfdTypes.humanActor') }, icon: User, color: 'text-green-600 dark:text-green-400' },
  { type: 'systemActor', get label() { return i18n.t('dfd-editor:dfdTypes.systemActor') }, icon: Server, color: 'text-slate-600 dark:text-muted-foreground' },
  { type: 'process', get label() { return i18n.t('dfd-editor:dfdTypes.process') }, icon: Cog, color: 'text-blue-600 dark:text-blue-400' },
  { type: 'datastore', get label() { return i18n.t('dfd-editor:dfdTypes.datastore') }, icon: Database, color: 'text-purple-600 dark:text-purple-400' },
  // A zone's type (trust, network, ...) is picked in the panel after placing it.
  { type: 'trustZone', get label() { return i18n.t('dfd-editor:dfdTypes.trustZone') }, icon: Shield, color: 'text-orange-600 dark:text-orange-400' },
  { type: 'systemScope', get label() { return i18n.t('dfd-editor:dfdTypes.systemScope') }, icon: Box, color: 'text-gray-600 dark:text-muted-foreground' },
  { type: 'stickyNote', get label() { return i18n.t('dfd-editor:dfdTypes.stickyNote') }, icon: StickyNote, color: 'text-amber-700 dark:text-amber-300' },
  { type: 'table', get label() { return i18n.t('dfd-editor:dfdTypes.table') }, icon: Table, color: 'text-sky-700 dark:text-sky-300' },
]

const categoryIcons: Record<string, { icon: React.ComponentType<{ className?: string }>; color: string }> = {
  process: { icon: Cog, color: 'text-blue-600 dark:text-blue-400' },
  datastore: { icon: Database, color: 'text-purple-600 dark:text-purple-400' },
  external_human_actor: { icon: User, color: 'text-green-600 dark:text-green-400' },
  external_system_actor: { icon: Server, color: 'text-slate-600 dark:text-muted-foreground' },
}

function handleDfdTypeDragStart(event: React.DragEvent, nodeType: DiagramNodeType) {
  event.dataTransfer.setData('application/reactflow-node-type', nodeType)
  event.dataTransfer.effectAllowed = 'move'
}

function handleComponentDragStart(event: React.DragEvent, item: ComponentLibraryItem) {
  const nodeType = categoryToNodeType(item.category)
  event.dataTransfer.setData('application/reactflow-node-type', nodeType)
  event.dataTransfer.setData('application/reactflow-component-ref', item.slug || item.qualifiedSlug || '')
  event.dataTransfer.setData('application/reactflow-component-name', item.name)
  event.dataTransfer.effectAllowed = 'move'
}

function CollapsibleSection({
  title,
  icon,
  defaultOpen = true,
  children,
}: {
  title: string
  icon?: React.ReactNode
  defaultOpen?: boolean
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)

  return (
    <div>
      <button
        type="button"
        className="flex items-center gap-1.5 w-full px-3 py-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wider hover:bg-muted/50"
        onClick={() => setOpen(!open)}
      >
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        {icon}
        <span className="truncate">{title}</span>
      </button>
      {open && <div className="pb-1">{children}</div>}
    </div>
  )
}

export function ComponentPanel({
  threatModelId,
  onClose,
  connectionMode = false,
  onConnectionModeChange,
  boundaryMode = false,
  onBoundaryModeChange,
  getCanvasCenterPosition,
  notationStyle = 'dfd3',
}: ComponentPanelProps) {
  const { t } = useTranslation(['dfd-editor', 'common'])
  const [searchQuery, setSearchQuery] = useState('')
  const [tablePickerOpen, setTablePickerOpen] = useState(false)
  const { groups, isLoading } = useGroupedComponentLibrary(threatModelId)
  const { createNode } = useCreateNode(notationStyle)
  const normalizedQuery = searchQuery.toLowerCase().trim()
  const showLibrary = !!threatModelId

  const filteredDfdTypes = useMemo(() => {
    if (!normalizedQuery) return dfdTypes
    return dfdTypes.filter((item) => item.label.toLowerCase().includes(normalizedQuery))
  }, [normalizedQuery])

  const showTrustBoundary = !normalizedQuery || 'boundary'.includes(normalizedQuery) || 'trust boundary'.includes(normalizedQuery)
  const showFlow = !normalizedQuery || 'flow'.includes(normalizedQuery)

  const filteredGroups = useMemo(() => {
    if (!normalizedQuery) return groups
    return groups
      .map((group) => ({
        ...group,
        components: group.components.filter((c) =>
          c.name.toLowerCase().includes(normalizedQuery) ||
          c.provider.toLowerCase().includes(normalizedQuery)
        ),
      }))
      .filter((group) => group.components.length > 0)
  }, [groups, normalizedQuery])

  const handleClearSearch = useCallback(() => setSearchQuery(''), [])

  const handleClickToPlace = useCallback(
    (type: DiagramNodeType, options?: CreateNodeOptions) => {
      if (!getCanvasCenterPosition) return
      const center = getCanvasCenterPosition()
      createNode(type, center, options)
    },
    [createNode, getCanvasCenterPosition]
  )

  return (
    <div className="w-64 bg-background border-r h-full flex flex-col">
      <div className="flex items-center justify-between px-3 py-2 border-b">
        <span className="text-sm font-semibold">{t('common:components')}</span>
        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={onClose}>
          <X className="h-4 w-4" />
        </Button>
      </div>

      {showLibrary && (
        <div className="px-3 py-2">
          <div className="relative">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder={t('componentPanel.searchComponents')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-7 h-8 text-sm"
            />
            {searchQuery && (
              <button
                type="button"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                onClick={handleClearSearch}
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
      )}

      <ScrollArea className="flex-1">
        <div className="pb-4">
          {(filteredDfdTypes.length > 0 || showTrustBoundary || showFlow) && (
            <CollapsibleSection title={t('componentPanel.threatModeling')} icon={<Shield className="h-3 w-3" />}>
              {filteredDfdTypes.map((item) => {
                const row = (
                  <div
                    draggable
                    onDragStart={(e) => handleDfdTypeDragStart(e, item.type)}
                    onClick={item.type === 'table' ? undefined : () => handleClickToPlace(item.type)}
                    className="flex items-center gap-2 px-4 py-1.5 cursor-grab active:cursor-grabbing hover:bg-muted/50 text-sm select-none"
                  >
                    <item.icon className={`h-4 w-4 flex-shrink-0 ${item.color}`} />
                    <span className="truncate">{item.label}</span>
                  </div>
                )

                // A table's size is chosen before it exists, so clicking opens a
                // picker rather than placing immediately. Dragging still drops a
                // default-sized table — a drag has nowhere to put the choice.
                if (item.type !== 'table') return <Fragment key={item.type}>{row}</Fragment>

                return (
                  <Popover key={item.type} open={tablePickerOpen} onOpenChange={setTablePickerOpen}>
                    <PopoverTrigger asChild>{row}</PopoverTrigger>
                    <PopoverContent side="right" align="start" className="w-auto">
                      <TableGridPicker
                        onPick={(size) => {
                          setTablePickerOpen(false)
                          handleClickToPlace('table', { tableSize: size })
                        }}
                      />
                    </PopoverContent>
                  </Popover>
                )
              })}
              {showTrustBoundary && onBoundaryModeChange && (
                <div
                  onClick={() => onBoundaryModeChange(!boundaryMode)}
                  className={cn(
                    'flex items-center gap-2 px-4 py-1.5 cursor-pointer text-sm select-none',
                    boundaryMode ? 'bg-primary text-primary-foreground' : 'text-amber-700 hover:bg-muted/50 dark:text-amber-300'
                  )}
                >
                  <ShieldCheck className="h-4 w-4 flex-shrink-0" />
                  <span className="truncate">{t('componentPanel.boundary')}</span>
                </div>
              )}
              {showFlow && onConnectionModeChange && (
                <div
                  onClick={() => onConnectionModeChange(!connectionMode)}
                  className={cn(
                    'flex items-center gap-2 px-4 py-1.5 cursor-pointer text-sm select-none',
                    connectionMode ? 'bg-primary text-primary-foreground' : 'hover:bg-muted/50'
                  )}
                >
                  <ArrowUp className="h-4 w-4 flex-shrink-0" />
                  <span className="truncate">{t('componentPanel.flow')}</span>
                </div>
              )}
            </CollapsibleSection>
          )}

          {showLibrary && isLoading && (
            <div className="px-4 py-3 text-xs text-muted-foreground">{t('componentPanel.loadingLibraries')}</div>
          )}

          {showLibrary && filteredGroups.map((group) => (
            <CollapsibleSection
              key={group.packSlug}
              title={group.packName}
              icon={<Package className="h-3 w-3" />}
              defaultOpen={!!normalizedQuery}
            >
              {group.components.map((item) => {
                const iconConfig = categoryIcons[item.category]
                const FallbackIcon = iconConfig?.icon || Cog
                const iconColor = iconConfig?.color || 'text-muted-foreground'

                return (
                  <div
                    key={item.qualifiedSlug || item.slug}
                    draggable
                    onDragStart={(e) => handleComponentDragStart(e, item)}
                    className="flex items-center gap-2 px-4 py-1.5 cursor-grab active:cursor-grabbing hover:bg-muted/50 text-sm select-none"
                  >
                    {item.iconSvg ? (
                      <SvgIcon svg={item.iconSvg} className="h-4 w-4 flex-shrink-0" />
                    ) : (
                      <FallbackIcon className={`h-4 w-4 flex-shrink-0 ${iconColor}`} />
                    )}
                    <span className="truncate">{item.name}</span>
                  </div>
                )
              })}
            </CollapsibleSection>
          ))}

          {showLibrary && !isLoading && groups.length === 0 && (
            <div className="px-4 py-3 text-xs text-muted-foreground">
              {t('componentPanel.connectComponentPacksInLibrariesTo')}
            </div>
          )}
        </div>
      </ScrollArea>
    </div>
  )
}
