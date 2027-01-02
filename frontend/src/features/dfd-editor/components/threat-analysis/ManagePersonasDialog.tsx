/**
 * "Manage threat actors" (plan J10): list, create, edit and delete the
 * model's threat actors (stored as personas), and add a common one with one
 * click. Delete says how many threats use the actor; the backend clears the
 * key on those threats.
 */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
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
import {
  useCreateThreatPersona,
  useDeleteThreatPersona,
  useThreatPersonas,
  useUpdateThreatPersona,
  type ThreatPersona,
  type ThreatPersonaInput,
} from '@/features/threat-models/api/personas'
import { symbolicNameFromName } from './persona-utils'
import { commonActorPersonaInput, commonActorsNotYetAdded, type PredefinedActor } from './actor-utils'

const SKILL_LEVELS = ['none', 'minimal', 'operational', 'adept'] as const

interface PersonaForm {
  name: string
  description: string
  isPerson: boolean
  maliciousIntent: boolean
  skillLevel: string
  motivation: string
  resources: string
  objectives: string
}

const EMPTY_FORM: PersonaForm = {
  name: '',
  description: '',
  isPerson: true,
  maliciousIntent: true,
  skillLevel: 'operational',
  motivation: '',
  resources: '',
  objectives: '',
}

function formFromPersona(persona: ThreatPersona): PersonaForm {
  return {
    name: persona.name,
    description: persona.description,
    isPerson: persona.isPerson,
    maliciousIntent: persona.maliciousIntent,
    skillLevel: persona.skillLevel || 'operational',
    motivation: persona.motivation,
    resources: persona.resources,
    objectives: persona.objectives,
  }
}

interface ManagePersonasDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  threatModelId: string
}

export function ManagePersonasDialog({ open, onOpenChange, threatModelId }: ManagePersonasDialogProps) {
  const { t } = useTranslation(['dfd-editor', 'common'])
  const { data: personas = [], isLoading } = useThreatPersonas(threatModelId)
  const createPersona = useCreateThreatPersona(threatModelId)
  const updatePersona = useUpdateThreatPersona(threatModelId)
  const deletePersona = useDeleteThreatPersona(threatModelId)

  const [editing, setEditing] = useState<{ personaId: number | null; form: PersonaForm } | null>(null)
  const [deleting, setDeleting] = useState<ThreatPersona | null>(null)

  const isSaving = createPersona.isPending || updatePersona.isPending
  const commonActors = commonActorsNotYetAdded(personas)

  const dialogTitle = !editing
    ? t('managePersonasDialog.manageThreatActors')
    : editing.personaId === null
      ? t('managePersonasDialog.newThreatActor')
      : t('managePersonasDialog.editThreatActor')

  const addCommonActor = (actor: PredefinedActor) => {
    createPersona.mutate(commonActorPersonaInput(actor), {
      onSuccess: () => toast.success(t('managePersonasDialog.addedToThisModelsThreatActors', { label: actor.label })),
      onError: () => toast.error(t('managePersonasDialog.couldNotAddToTheThreat', { label: actor.label })),
    })
  }

  const handleSave = () => {
    if (!editing || !editing.form.name.trim()) return
    const data: ThreatPersonaInput = {
      symbolicName: symbolicNameFromName(editing.form.name),
      name: editing.form.name.trim(),
      description: editing.form.description,
      isPerson: editing.form.isPerson,
      maliciousIntent: editing.form.maliciousIntent,
      skillLevel: editing.form.skillLevel,
      motivation: editing.form.motivation,
      resources: editing.form.resources,
      objectives: editing.form.objectives,
    }
    const onSuccess = () => {
      toast.success(editing.personaId === null ? t('managePersonasDialog.threatActorAdded') : t('managePersonasDialog.threatActorUpdated'))
      setEditing(null)
    }
    const onError = () => toast.error(t('managePersonasDialog.couldNotSaveTheThreatActor'))
    if (editing.personaId === null) {
      createPersona.mutate(data, { onSuccess, onError })
    } else {
      // The symbolic name is stable; a rename keeps it.
      const patch: Partial<ThreatPersonaInput> = { ...data }
      delete patch.symbolicName
      updatePersona.mutate({ personaId: editing.personaId, data: patch }, { onSuccess, onError })
    }
  }

  const updateForm = (patch: Partial<PersonaForm>) =>
    setEditing((current) => (current ? { ...current, form: { ...current.form, ...patch } } : current))

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{dialogTitle}</DialogTitle>
            <DialogDescription>
              {editing
                ? t('managePersonasDialog.describeTheAttackerTheNameIs')
                : t('managePersonasDialog.theAttackersThisModelConsiders')}
            </DialogDescription>
          </DialogHeader>

          {editing ? (
            <div className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="persona-name">{t('managePersonasDialog.name')}</Label>
                <Input
                  id="persona-name"
                  value={editing.form.name}
                  onChange={(event) => updateForm({ name: event.target.value })}
                  placeholder={t('managePersonasDialog.disgruntledOperator')}
                  autoFocus
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="persona-description">{t('common:description')}</Label>
                <Textarea
                  id="persona-description"
                  rows={2}
                  value={editing.form.description}
                  onChange={(event) => updateForm({ description: event.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={editing.form.isPerson}
                    onCheckedChange={(checked) => updateForm({ isPerson: checked === true })}
                  />
                  {t('managePersonasDialog.aPersonNotASystem')}
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={editing.form.maliciousIntent}
                    onCheckedChange={(checked) => updateForm({ maliciousIntent: checked === true })}
                  />
                  {t('managePersonasDialog.maliciousIntent')}
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>{t('managePersonasDialog.skillLevel')}</Label>
                  <Select value={editing.form.skillLevel} onValueChange={(value) => updateForm({ skillLevel: value })}>
                    <SelectTrigger aria-label={t('managePersonasDialog.skillLevel')}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SKILL_LEVELS.map((level) => (
                        <SelectItem key={level} value={level} className="capitalize">
                          {level}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="persona-motivation">{t('managePersonasDialog.motivation')}</Label>
                  <Input
                    id="persona-motivation"
                    value={editing.form.motivation}
                    onChange={(event) => updateForm({ motivation: event.target.value })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="persona-resources">{t('managePersonasDialog.resources')}</Label>
                  <Input
                    id="persona-resources"
                    value={editing.form.resources}
                    onChange={(event) => updateForm({ resources: event.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="persona-objectives">{t('managePersonasDialog.objectives')}</Label>
                  <Input
                    id="persona-objectives"
                    value={editing.form.objectives}
                    onChange={(event) => updateForm({ objectives: event.target.value })}
                  />
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setEditing(null)} disabled={isSaving}>
                  {t('common:cancel')}
                </Button>
                <Button onClick={handleSave} disabled={!editing.form.name.trim() || isSaving}>
                  {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  {editing.personaId === null ? t('managePersonasDialog.addThreatActor') : t('managePersonasDialog.saveThreatActor')}
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="space-y-3">
              {isLoading ? (
                <p className="text-sm text-muted-foreground">{t('managePersonasDialog.loadingThreatActors')}</p>
              ) : personas.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t('managePersonasDialog.noThreatActorsYet')}</p>
              ) : (
                <ul className="divide-y rounded-md border">
                  {personas.map((persona) => (
                    <li key={persona.id} className="flex items-center justify-between gap-2 px-3 py-2">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium">{persona.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {t('managePersonasDialog.usedBy', { count: persona.threatCount ?? 0 })}
                          {persona.description ? ` · ${persona.description}` : ''}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          aria-label={t('managePersonasDialog.edit', { name: persona.name })}
                          onClick={() => setEditing({ personaId: persona.id, form: formFromPersona(persona) })}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-destructive"
                          aria-label={t('managePersonasDialog.delete', { name: persona.name })}
                          onClick={() => setDeleting(persona)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {!isLoading && commonActors.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-muted-foreground">{t('managePersonasDialog.addACommonThreatActor')}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {commonActors.map((actor) => (
                      <Button
                        key={actor.value}
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 gap-1 px-2 text-xs"
                        disabled={createPersona.isPending}
                        onClick={() => addCommonActor(actor)}
                      >
                        <Plus className="h-3 w-3" />
                        {actor.label}
                      </Button>
                    ))}
                  </div>
                </div>
              )}
              <DialogFooter>
                <Button variant="outline" onClick={() => onOpenChange(false)}>
                  {t('common:close')}
                </Button>
                <Button onClick={() => setEditing({ personaId: null, form: EMPTY_FORM })}>
                  <Plus className="mr-1 h-4 w-4" />{' '}{t('managePersonasDialog.newThreatActor')}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleting !== null} onOpenChange={(isOpen) => !isOpen && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('managePersonasDialog.deleteThreatActor', { name: deleting?.name })}</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting?.threatCount
                ? t('managePersonasDialog.useThisThreatActorTheyKeep', { count: deleting.threatCount })
                : t('managePersonasDialog.noThreatUsesThisThreatActor')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletePersona.isPending}>{t('common:cancel')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deletePersona.isPending}
              onClick={(event) => {
                event.preventDefault()
                if (!deleting) return
                deletePersona.mutate(deleting.id, {
                  onSuccess: () => {
                    toast.success(t('managePersonasDialog.threatActorDeleted'))
                    setDeleting(null)
                  },
                  onError: () => toast.error(t('managePersonasDialog.couldNotDeleteTheThreatActor')),
                })
              }}
            >
              {deletePersona.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              {t('common:delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
