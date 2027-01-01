import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus, Check, AlertTriangle } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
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
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useGuestEditor } from '../context/GuestEditorContext'
import type { GuestRatingLevel, GuestTargetRef, GuestThreat, ThreatStatus } from '../types'
import { GUEST_RATING_LEVELS, GUEST_THREAT_STATUS_OPTIONS, RATIONALE_REQUIRED_STATUSES, threatDisplayNumber } from '../types'
import { STRIDE_CATEGORIES, type STRIDECategory } from '@/types/domain'
import { GuestTargetPicker } from './GuestTargetPicker'
import { hiddenTargetsNote } from '../lib/guest-targets'

interface GuestThreatDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The element the dialog was opened from; preselected for a new threat. */
  initialTarget?: GuestTargetRef | null
  /** Opened from the whole-system entry: a new threat starts as whole system. */
  initialWholeSystem?: boolean
  targetName?: string
  /** When provided, the dialog operates in edit mode */
  editThreat?: GuestThreat
}

export function GuestThreatDialog(props: GuestThreatDialogProps) {
  const { open, onOpenChange } = props
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* The form mounts with the dialog, so its state starts fresh on every open. */}
      {open && <GuestThreatDialogForm {...props} />}
    </Dialog>
  )
}

function GuestThreatDialogForm({
  onOpenChange,
  initialTarget,
  initialWholeSystem = false,
  targetName,
  editThreat,
}: GuestThreatDialogProps) {
  const { t } = useTranslation(['guest-editor', 'common'])
  const guestEditor = useGuestEditor()
  const [name, setName] = useState(editThreat?.name ?? '')
  const [description, setDescription] = useState(editThreat?.description ?? '')
  const [level, setLevel] = useState<GuestRatingLevel>(editThreat?.level ?? '')
  const [category, setCategory] = useState(editThreat?.category ?? '')
  const [status, setStatus] = useState<ThreatStatus>(editThreat?.status ?? 'open')
  const [decisionRationale, setDecisionRationale] = useState(editThreat?.decisionRationale ?? '')
  const [targets, setTargets] = useState<GuestTargetRef[]>(editThreat ? editThreat.targets : initialTarget ? [initialTarget] : [])
  const [wholeSystem, setWholeSystem] = useState(editThreat ? editThreat.wholeSystem : initialWholeSystem)

  const [confirmMessage, setConfirmMessage] = useState<string | null>(null)

  const isEditMode = !!editThreat
  const rationaleRequired = RATIONALE_REQUIRED_STATUSES.includes(status)
  const showRationaleWarning = rationaleRequired && !decisionRationale.trim()
  const hiddenRefs = editThreat?.hiddenTargetRefs ?? []
  const hasTargets = wholeSystem || targets.length > 0 || hiddenRefs.length > 0

  const handleSubmit = () => {
    if (!name.trim() || !guestEditor || !hasTargets) return

    // If rationale is required but empty, show confirmation dialog
    if (showRationaleWarning) {
      const statusLabel = GUEST_THREAT_STATUS_OPTIONS.find((o) => o.value === status)?.label ?? status
      setConfirmMessage(
        t('guestThreatDialogForm.aDecisionRationaleIsRecommendedFor', { statusLabel })
      )
      return
    }

    // If status is "mitigate", warn about countermeasures
    if (status === 'mitigate') {
      const countermeasureCount = isEditMode
        ? guestEditor.getCountermeasureCount(editThreat.id)
        : 0
      if (countermeasureCount === 0) {
        setConfirmMessage(
          isEditMode
            ? t('guestThreatDialogForm.thisThreatHasNoControlsYet')
            : t('guestThreatDialogForm.atLeastOneControlIsExpected')
        )
        return
      }
    }

    commitThreat()
  }

  const commitThreat = () => {
    if (!name.trim() || !guestEditor || !hasTargets) return

    if (isEditMode) {
      guestEditor.updateThreat(editThreat.id, {
        name: name.trim(),
        description: description.trim(),
        level,
        category: (category as STRIDECategory) || undefined,
        status,
        decisionRationale: decisionRationale.trim() || undefined,
        targets: wholeSystem ? [] : targets,
        wholeSystem,
      })
    } else {
      guestEditor.addThreat({
        name: name.trim(),
        description: description.trim(),
        level,
        category: (category as STRIDECategory) || undefined,
        status,
        decisionRationale: decisionRationale.trim() || undefined,
        targets: wholeSystem ? [] : targets,
        wholeSystem,
      })
    }
    onOpenChange(false)
  }

  const subtitle = isEditMode
    ? t('guestThreatDialogForm.editing', { threatDisplayNumber: threatDisplayNumber(editThreat) })
    : targetName
      ? t('guestThreatDialogForm.addAThreatTo', { targetName })
      : t('guestThreatDialogForm.addAThreat')

  return (
    <>
      <DialogContent className="sm:max-w-[560px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEditMode ? t('guestThreatDialogForm.editThreat') : t('guestThreatDialogForm.addThreat')}</DialogTitle>
          <DialogDescription>{subtitle}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="threat-name">{t('guestThreatDialogForm.threatName')}</Label>
            <Input
              id="threat-name"
              placeholder={t('guestThreatDialogForm.enterThreatName')}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && name.trim()) handleSubmit()
              }}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="threat-description">{t('common:description')}</Label>
            <Textarea
              id="threat-description"
              placeholder={t('guestThreatDialogForm.describeTheThreat')}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
            />
          </div>

          <div className="space-y-2">
            <Label>{t('guestThreatDialogForm.appliesTo')}</Label>
            <GuestTargetPicker
              nodes={guestEditor?.nodes ?? []}
              edges={guestEditor?.edges ?? []}
              selected={targets}
              onChange={setTargets}
              wholeSystem={wholeSystem}
              onWholeSystemChange={setWholeSystem}
              hiddenNote={editThreat ? hiddenTargetsNote(hiddenRefs, editThreat.hiddenBlueprintTargetCount) : null}
              idPrefix="threat-target"
            />
            {!hasTargets && (
              <p className="text-xs text-amber-600 dark:text-amber-400">{t('guestThreatDialogForm.pickAtLeastOneElementOr')}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="threat-level">{t('common:severity')}</Label>
            <Select value={level || 'none'} onValueChange={(value) => setLevel(value === 'none' ? '' : (value as GuestRatingLevel))}>
              <SelectTrigger id="threat-level">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t('guestThreatDialogForm.notRated')}</SelectItem>
                {GUEST_RATING_LEVELS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="threat-category">{t('guestThreatDialogForm.strideCategory')}</Label>
            <Select
              value={category || 'none'}
              onValueChange={(value) => setCategory(value === 'none' ? '' : value)}
            >
              <SelectTrigger id="threat-category">
                <SelectValue placeholder={t('guestThreatDialogForm.selectACategory')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t('common:none')}</SelectItem>
                {STRIDE_CATEGORIES.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="threat-status">{t('guestThreatDialogForm.triage')}</Label>
            <Select value={status} onValueChange={(v) => setStatus(v as ThreatStatus)}>
              <SelectTrigger id="threat-status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {GUEST_THREAT_STATUS_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    <div>
                      <span>{opt.label}</span>
                      <span className="ml-2 text-muted-foreground text-xs">{opt.description}</span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {status !== 'open' && (
            <div className="space-y-2">
              <Label htmlFor="threat-rationale">
                {rationaleRequired
                  ? t('guestThreatDialogForm.decisionRationaleRequired')
                  : t('guestThreatDialogForm.decisionRationaleOptional')}
              </Label>
              <Textarea
                id="threat-rationale"
                placeholder={t('guestThreatDialogForm.explainTheRationaleForThisDecision')}
                value={decisionRationale}
                onChange={(e) => setDecisionRationale(e.target.value)}
                rows={2}
              />
              {showRationaleWarning && (
                <div className="flex items-center gap-1.5 text-amber-600 text-xs dark:text-amber-400">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>{t('guestThreatDialogForm.rationaleIsRecommendedForStatus', { status })}</span>
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('common:cancel')}
          </Button>
          <Button onClick={handleSubmit} disabled={!name.trim() || !hasTargets}>
            {isEditMode ? (
              <>
                <Check className="h-4 w-4 mr-2" />
                {t('common:save')}
              </>
            ) : (
              <>
                <Plus className="h-4 w-4 mr-2" />
                {t('guestThreatDialogForm.addThreat')}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>

      <AlertDialog open={confirmMessage !== null} onOpenChange={(open) => { if (!open) setConfirmMessage(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {showRationaleWarning ? t('guestThreatDialogForm.missingDecisionRationale') : t('guestThreatDialogForm.controlsRequired')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmMessage}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('guestThreatDialogForm.goBack')}</AlertDialogCancel>
            <AlertDialogAction onClick={commitThreat}>
              {showRationaleWarning ? t('guestThreatDialogForm.proceedAnyway') : t('guestThreatDialogForm.proceed')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
