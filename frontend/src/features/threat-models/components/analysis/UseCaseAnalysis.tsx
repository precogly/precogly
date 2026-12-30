/** Use case, abuse case, threat, control: picking one lists the next. An abuse
 *  case of several use cases shows under each. */

import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Link2, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable'
import { cn } from '@/lib/utils'
import {
  useAbuseCases,
  useDeleteAbuseCase,
  useUnlinkAbuseCaseThreat,
  useUseCases,
} from '@/features/threat-models/api/threat-models'
import { AbuseCaseDialog } from '@/features/threat-models/components/use-cases/AbuseCaseDialog'
import { UseCaseDialog } from '@/features/threat-models/components/use-cases/UseCaseDialog'
import { USE_CASE_GAP_LABELS, errorMessages } from '@/features/threat-models/components/use-cases/use-case-utils'
import type { AbuseCase } from '@/features/threat-models/types/core'
import type { Threat } from '@/features/threat-models/types/threat'
import { LinkThreatDialog } from '@/features/dfd-editor/components/threat-analysis/LinkThreatDialog'
import { StepNumber } from '@/features/dfd-editor/components/threat-analysis/StepNumber'
import {
  abuseCaseHasNoThreat,
  abuseCasesForColumnEntry,
  buildAddThreatPreset,
  buildUseCaseTree,
  columnEntryForSelection,
  threatsForUseCaseSelection,
  type UseCaseViewSelection,
} from '@/features/dfd-editor/components/threat-analysis/use-case-view-utils'
import { AddControlButton } from './AddControlButton'
import { AddThreatDialog } from './ThreatDialog'
import { ThreatColumn } from './ThreatColumn'
import { ThreatControls } from './ThreatControls'

const GAP_BADGE_CLASS = 'shrink-0 border-amber-300 bg-amber-50 px-1 py-0 text-[10px] font-normal text-amber-800 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-300'

/** A column header: step number, title, actions on the right, and a muted line under it. */
function ColumnHeader({
  step,
  title,
  actions,
  children,
}: {
  step: number
  title: string
  actions?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="border-b px-3 py-2" data-testid={`use-case-view-step-${step}`}>
      <div className="flex min-h-7 items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-medium">
          <StepNumber step={step} />
          {title}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
      </div>
      {children && <div className="text-xs text-muted-foreground">{children}</div>}
    </div>
  )
}

/** A selectable row of the first two columns. */
function ColumnRow({
  isSelected,
  onSelect,
  testKey,
  children,
}: {
  isSelected: boolean
  onSelect: () => void
  testKey: string
  children: ReactNode
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      data-tree-key={testKey}
      aria-pressed={isSelected}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onSelect()
        }
      }}
      className={cn(
        'group w-full cursor-pointer rounded-md border p-1.5 text-left transition-colors',
        isSelected ? 'border-slate-300 dark:border-border bg-slate-100 dark:bg-muted' : 'border-transparent hover:bg-slate-50 dark:hover:bg-accent'
      )}
    >
      {children}
    </div>
  )
}

export function UseCaseAnalysis({
  threatModelId,
  threats,
  canEdit,
}: {
  threatModelId: string
  threats: Threat[]
  canEdit: boolean
}) {
  const { t } = useTranslation(['threat-models', 'common'])
  const [selection, setSelection] = useState<UseCaseViewSelection | null>(null)
  const [openId, setOpenId] = useState<number | null>(null)
  const onSelectionChange = (next: UseCaseViewSelection | null) => {
    setSelection(next)
    setOpenId(null)
  }
  const { data: useCases = [] } = useUseCases(threatModelId)
  const { data: abuseCases = [] } = useAbuseCases(threatModelId)
  const unlinkThreat = useUnlinkAbuseCaseThreat(threatModelId)
  const deleteAbuseCase = useDeleteAbuseCase(threatModelId)

  // The abuse case dialog: create under a use case, or edit one. The target is kept
  // while the dialog closes, so its title and form do not change during the close animation.
  const [abuseCaseDialog, setAbuseCaseDialog] = useState<
    { mode: 'create'; useCaseId?: number } | { mode: 'edit'; abuseCase: AbuseCase }
  >({ mode: 'create' })
  const [abuseCaseDialogOpen, setAbuseCaseDialogOpen] = useState(false)
  const openAbuseCaseDialog = (target: { mode: 'create'; useCaseId?: number } | { mode: 'edit'; abuseCase: AbuseCase }) => {
    setAbuseCaseDialog(target)
    setAbuseCaseDialogOpen(true)
  }
  const [deleteAbuseCaseFor, setDeleteAbuseCaseFor] = useState<AbuseCase | null>(null)
  const [useCaseDialogOpen, setUseCaseDialogOpen] = useState(false)
  const [addThreatFor, setAddThreatFor] = useState<AbuseCase | null>(null)
  // Kept while the link dialog closes, like the abuse case dialog target.
  const [linkThreatFor, setLinkThreatFor] = useState<AbuseCase | null>(null)
  const [linkThreatOpen, setLinkThreatOpen] = useState(false)
  const openLinkThreatDialog = (abuseCase: AbuseCase) => {
    setLinkThreatFor(abuseCase)
    setLinkThreatOpen(true)
  }

  const tree = useMemo(() => buildUseCaseTree(useCases, abuseCases), [useCases, abuseCases])

  const selectedAbuseCase =
    selection?.kind === 'abuseCase' ? abuseCases.find((abuseCase) => abuseCase.id === selection.abuseCaseId) ?? null : null

  // Column 1's highlighted entry, and the abuse cases column 2 lists for it.
  const columnEntry = useMemo(() => columnEntryForSelection(selection, abuseCases), [selection, abuseCases])
  const columnUseCase =
    columnEntry?.kind === 'useCase' ? useCases.find((useCase) => useCase.id === columnEntry.useCaseId) ?? null : null
  const columnAbuseCases = useMemo(() => abuseCasesForColumnEntry(columnEntry, tree), [columnEntry, tree])

  // Column 3 lists threats only for an abuse case: one step at a time.
  const threatsOfSelection = useMemo(
    () => (selectedAbuseCase ? threatsForUseCaseSelection(selection, abuseCases, threats) : []),
    [selectedAbuseCase, selection, abuseCases, threats]
  )
  const openThreat = threatsOfSelection.find(({ id }) => id === openId)
  const selectionLabel = selectedAbuseCase ? t('useCaseAnalysis.abuseCase', { name: selectedAbuseCase.name }) : t('useCaseAnalysis.selectAnAbuseCase')

  const addThreatPreset = useMemo(
    () => (addThreatFor ? buildAddThreatPreset(addThreatFor, useCases) : null),
    [addThreatFor, useCases]
  )

  const handleUnlinkThreat = (threat: Threat) => {
    if (!selectedAbuseCase) return
    unlinkThreat.mutate(
      { abuseCaseId: selectedAbuseCase.id, threatId: threat.id },
      {
        onSuccess: () => toast.success(t('useCaseAnalysis.removedFromTheAbuseCaseIt', { displayNumber: threat.displayNumber })),
        onError: (error) => toast.error(errorMessages(error, t('useCaseAnalysis.couldNotRemoveTheThreat'))[0]),
      }
    )
  }

  const handleConfirmDeleteAbuseCase = () => {
    if (!deleteAbuseCaseFor) return
    const deleted = deleteAbuseCaseFor
    deleteAbuseCase.mutate(deleted.id, {
      onSuccess: () => {
        toast.success(t('useCaseAnalysis.abuseCaseDeleted'))
        setDeleteAbuseCaseFor(null)
        // Stay on the use case (or the "Not linked" group) the deleted abuse case was listed under.
        if (selection?.kind === 'abuseCase' && selection.abuseCaseId === deleted.id) {
          onSelectionChange(
            columnEntry?.kind === 'useCase' ? { kind: 'useCase', useCaseId: columnEntry.useCaseId } : columnEntry ? { kind: 'noUseCase' } : null
          )
        }
      },
      onError: () => toast.error(t('useCaseAnalysis.couldNotDeleteTheAbuseCase')),
    })
  }

  const columnEntryUseCaseId = columnEntry?.kind === 'useCase' ? columnEntry.useCaseId : null

  const renderAbuseCaseRow = (abuseCase: AbuseCase) => {
    const isSelected = selection?.kind === 'abuseCase' && selection.abuseCaseId === abuseCase.id
    const isShared = abuseCase.useCases.length > 1
    const actionClass = cn(
      'h-6 w-6 shrink-0 text-muted-foreground hover:text-foreground',
      isSelected ? '' : 'opacity-0 transition-opacity group-hover:opacity-100 touch:opacity-100'
    )
    return (
      <ColumnRow
        key={abuseCase.id}
        isSelected={isSelected}
        onSelect={() => onSelectionChange({ kind: 'abuseCase', abuseCaseId: abuseCase.id, useCaseId: columnEntryUseCaseId })}
        testKey={`abuse-case-${abuseCase.id}`}
      >
        <div className="flex items-center gap-1.5">
          <span className="min-w-0 flex-1 truncate text-sm">{abuseCase.name}</span>
          {isShared && (
            <Badge
              variant="outline"
              className="shrink-0 px-1 py-0 text-[10px] font-normal"
              title={t('useCaseAnalysis.misuses', { map: abuseCase.useCases.map((useCase) => useCase.name).join(', ') })}
            >
              {t('useCaseAnalysis.shared')}
            </Badge>
          )}
          {abuseCaseHasNoThreat(abuseCase) && (
            <Badge variant="outline" className={GAP_BADGE_CLASS}>
              {t('useCaseAnalysis.noThreat')}
            </Badge>
          )}
          {canEdit && (
            <>
          <Button
            variant="ghost"
            size="icon"
            className={actionClass}
            onClick={(event) => {
              event.stopPropagation()
              openAbuseCaseDialog({ mode: 'edit', abuseCase })
            }}
            title={t('useCaseAnalysis.editAbuseCase')}
            aria-label={t('useCaseAnalysis.edit', { name: abuseCase.name })}
          >
            <Pencil className="h-3 w-3" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className={cn(actionClass, 'hover:text-destructive')}
            onClick={(event) => {
              event.stopPropagation()
              setDeleteAbuseCaseFor(abuseCase)
            }}
            title={t('useCaseAnalysis.deleteAbuseCase')}
            aria-label={t('useCaseAnalysis.delete', { name: abuseCase.name })}
          >
            <Trash2 className="h-3 w-3" />
          </Button>
            </>
          )}
        </div>
      </ColumnRow>
    )
  }

  // Threat actions sit in the center column, as in the component view; the
  // tree only selects and edits the structure.
  const threatActions = (abuseCase: AbuseCase) => (
    <div className="flex items-center gap-1">
      <Button variant="outline" size="sm" className="h-7 gap-1 text-xs" onClick={() => setAddThreatFor(abuseCase)}>
        <Plus className="h-3 w-3" />
        {t('common:add')}
      </Button>
      <Button variant="outline" size="sm" className="h-7 gap-1 text-xs" onClick={() => openLinkThreatDialog(abuseCase)}>
        <Link2 className="h-3 w-3" />
        {t('useCaseAnalysis.existingThreat')}
      </Button>
    </div>
  )

  return (
    <div className="h-full min-h-0 overflow-hidden rounded-md border">
      <ResizablePanelGroup orientation="horizontal">
        {/* Column 1: use cases */}
        <ResizablePanel defaultSize="19%" minSize="12%" maxSize="30%">
          <div className="flex h-full flex-col">
            <ColumnHeader
              step={1}
              title={t('useCaseAnalysis.useCases')}
              actions={
                canEdit && (
                  <Button variant="outline" size="sm" className="h-7 gap-1 text-xs" onClick={() => setUseCaseDialogOpen(true)}>
                    <Plus className="h-3 w-3" />
                    {t('common:add')}
                  </Button>
                )
              }
            >
              {t('useCaseAnalysis.whatTheSystemIsFor')}
            </ColumnHeader>
            <ScrollArea className="flex-1">
              <div className="space-y-0.5 p-2" data-testid="use-case-column">
                {useCases.length === 0 && (
                  <div className="space-y-3 px-2 py-6 text-center">
                    <p className="text-sm text-muted-foreground">
                      {t('useCaseAnalysis.noUseCasesYetStartWith')}
                    </p>
                    {canEdit && (
                      <Button size="sm" className="gap-1" onClick={() => setUseCaseDialogOpen(true)}>
                        <Plus className="h-3 w-3" />
                        {t('useCaseAnalysis.addUseCase')}
                      </Button>
                    )}
                  </div>
                )}
                {tree.useCaseNodes.map((node) => (
                  <ColumnRow
                    key={node.useCase.id}
                    isSelected={columnEntry?.kind === 'useCase' && columnEntry.useCaseId === node.useCase.id}
                    onSelect={() => onSelectionChange({ kind: 'useCase', useCaseId: node.useCase.id })}
                    testKey={`use-case-${node.useCase.id}`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">{node.useCase.name}</span>
                      <span className="shrink-0 text-xs text-muted-foreground" title={t('useCaseAnalysis.abuseCases')}>
                        {node.abuseCases.length}
                      </span>
                    </div>
                    {node.gaps.length > 0 && (
                      <div className="mt-0.5 flex flex-wrap gap-1">
                        {node.gaps.map((gap) => (
                          <Badge key={gap} variant="outline" className={GAP_BADGE_CLASS}>
                            {USE_CASE_GAP_LABELS[gap]}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </ColumnRow>
                ))}
                {tree.unlinkedAbuseCases.length > 0 && (
                  <div className="mt-2 border-t pt-2">
                    <ColumnRow
                      isSelected={columnEntry?.kind === 'noUseCase'}
                      onSelect={() => onSelectionChange({ kind: 'noUseCase' })}
                      testKey="not-linked-to-use-case"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="min-w-0 flex-1 truncate text-sm italic text-muted-foreground">
                          {t('useCaseAnalysis.notLinkedToAUseCase')}
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground">{tree.unlinkedAbuseCases.length}</span>
                      </div>
                    </ColumnRow>
                  </div>
                )}
              </div>
            </ScrollArea>
          </div>
        </ResizablePanel>

        <ResizableHandle withHandle />

        {/* Column 2: abuse cases of the use case */}
        <ResizablePanel defaultSize="21%" minSize="12%" maxSize="35%">
          <div className="flex h-full flex-col">
            <ColumnHeader
              step={2}
              title={t('useCaseAnalysis.abuseCases')}
              actions={
                canEdit && columnEntry && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1 text-xs"
                    onClick={() => openAbuseCaseDialog({ mode: 'create', useCaseId: columnEntryUseCaseId ?? undefined })}
                  >
                    <Plus className="h-3 w-3" />
                    {t('common:add')}
                  </Button>
                )
              }
            >
              <span data-testid="abuse-case-column-label">
                {columnUseCase
                  ? t('useCaseAnalysis.howCanBeMisused', { name: columnUseCase.name })
                  : columnEntry?.kind === 'noUseCase'
                    ? t('useCaseAnalysis.notLinkedToAUseCase')
                    : t('useCaseAnalysis.selectAUseCase')}
              </span>
            </ColumnHeader>
            <ScrollArea className="flex-1">
              <div className="space-y-0.5 p-2" data-testid="abuse-case-column">
                {columnAbuseCases.map(renderAbuseCaseRow)}
                {columnEntry && columnAbuseCases.length === 0 && (
                  <div className="space-y-3 px-2 py-6 text-center">
                    <p className="text-sm text-muted-foreground">
                      {t('useCaseAnalysis.noAbuseCasesYetAskHow', { name: columnUseCase?.name ?? t('useCaseAnalysis.this') })}
                    </p>
                    {canEdit && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1"
                      onClick={() => openAbuseCaseDialog({ mode: 'create', useCaseId: columnEntryUseCaseId ?? undefined })}
                    >
                      <Plus className="h-3 w-3" />
                      {t('useCaseAnalysis.addAbuseCase')}
                    </Button>
                    )}
                  </div>
                )}
              </div>
            </ScrollArea>
          </div>
        </ResizablePanel>

        <ResizableHandle withHandle />

        {/* Column 3: threats of the abuse case */}
        <ResizablePanel defaultSize="30%" minSize="18%" maxSize="50%">
          <div className="flex h-full flex-col">
            <ColumnHeader
              step={3}
              title={t('common:threats')}
              actions={canEdit && selectedAbuseCase && threatActions(selectedAbuseCase)}
            >
              <span data-testid="selection-label">{selectionLabel}</span>
              {selectedAbuseCase?.description && (
                <p className="mt-1" data-testid="abuse-case-description">
                  {selectedAbuseCase.description}
                </p>
              )}
            </ColumnHeader>

            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              {selectedAbuseCase && (
                <ThreatColumn
                  key={selectedAbuseCase.id}
                  threats={threatsOfSelection}
                  openId={openId}
                  onOpen={setOpenId}
                  canEdit={canEdit}
                  emptyText={t('useCaseAnalysis.addTheThreatsThisAbuseCase')}
                  action={
                    canEdit
                      ? (threat) => (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6"
                            title={t('useCaseAnalysis.removeFromTheAbuseCase')}
                            aria-label={t('useCaseAnalysis.removeThreatFromAbuseCase', { displayNumber: threat.displayNumber })}
                            onClick={() => handleUnlinkThreat(threat)}
                          >
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        )
                      : undefined
                  }
                />
              )}
            </div>
          </div>
        </ResizablePanel>

        <ResizableHandle withHandle />

        {/* Column 4: the controls of the threat */}
        <ResizablePanel defaultSize="30%" minSize="18%">
          <div className="flex h-full flex-col">
            <ColumnHeader
              step={4}
              title={t('common:controls')}
              actions={canEdit && openThreat && <AddControlButton threat={openThreat} small />}
            >
              {openThreat ? t('useCaseAnalysis.for', { displayNumber: openThreat.displayNumber }) : t('useCaseAnalysis.selectAThreat')}
            </ColumnHeader>
            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              {openThreat && (
                <ThreatControls key={openThreat.id} threat={openThreat} canEdit={canEdit} />
              )}
            </div>
          </div>
        </ResizablePanel>
      </ResizablePanelGroup>

      <UseCaseDialog
        threatModelId={threatModelId}
        open={useCaseDialogOpen}
        onOpenChange={setUseCaseDialogOpen}
        onSaved={(saved) => onSelectionChange({ kind: 'useCase', useCaseId: saved.id })}
      />

      <AbuseCaseDialog
        threatModelId={threatModelId}
        open={abuseCaseDialogOpen}
        onOpenChange={setAbuseCaseDialogOpen}
        abuseCase={abuseCaseDialog?.mode === 'edit' ? abuseCaseDialog.abuseCase : undefined}
        defaultUseCaseId={abuseCaseDialog?.mode === 'create' ? abuseCaseDialog.useCaseId : undefined}
        onSaved={(saved) => {
          if (abuseCaseDialog?.mode === 'create') {
            onSelectionChange({ kind: 'abuseCase', abuseCaseId: saved.id, useCaseId: abuseCaseDialog.useCaseId ?? null })
          }
        }}
      />

      {addThreatFor && addThreatPreset && (
        <AddThreatDialog
          threatModelId={threatModelId}
          place={{
            name: addThreatFor.name,
            targets: addThreatPreset.initialTargets,
            suggestedTargets: addThreatPreset.suggestedTargets,
            actorPersona: addThreatPreset.initialActor?.actorPersona,
            abuseCaseIds: [addThreatFor.id],
          }}
          onAdded={(added) => setOpenId(added[0]?.id ?? null)}
          onClose={() => setAddThreatFor(null)}
        />
      )}

      <LinkThreatDialog
        threatModelId={threatModelId}
        abuseCase={linkThreatFor}
        threats={threats}
        open={linkThreatOpen}
        onOpenChange={setLinkThreatOpen}
      />

      <AlertDialog
        open={deleteAbuseCaseFor !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteAbuseCaseFor(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('useCaseAnalysis.deleteAbuseCaseTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('useCaseAnalysis.thisDeletesItsThreatsStayIn', { name: deleteAbuseCaseFor?.name })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteAbuseCase.isPending}>{t('common:cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault()
                handleConfirmDeleteAbuseCase()
              }}
              disabled={deleteAbuseCase.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteAbuseCase.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />{' '}{t('useCaseAnalysis.deleting')}
                </>
              ) : (
                t('common:delete')
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
