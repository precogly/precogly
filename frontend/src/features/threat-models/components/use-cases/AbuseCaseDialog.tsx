/** Create or edit an abuse case. Threats are linked in the threat analysis view, not here. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { MultiSelectCombobox } from '@/components/ui/multi-select-combobox'
import { FormDialog } from '@/features/organization/components/FormDialog'
import { ActorPicker } from '@/features/dfd-editor/components/threat-analysis/ActorPicker'
import {
  useCreateAbuseCase,
  useUpdateAbuseCase,
  useUseCases,
} from '@/features/threat-models/api/threat-models'
import { useThreatPersonas } from '@/features/threat-models/api/personas'
import type { AbuseCase } from '@/features/threat-models/types/core'
import { ComponentFlowPicker } from './ComponentFlowPicker'
import { FlowStepsEditor } from './FlowStepsEditor'
import { ABUSE_CASE_EXAMPLES, abuseCaseHelp } from './use-case-examples'
import { StringListEditor } from './StringListEditor'
import { initialAbuseCaseForm, buildAbuseCaseInput, type AbuseCaseFormState } from './use-case-utils'


interface AbuseCaseDialogProps {
  threatModelId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Edit this abuse case; omit to create. */
  abuseCase?: AbuseCase
  /** Use case to link a new abuse case to (the "+ Abuse case" action under a use case). */
  defaultUseCaseId?: number
  onSaved?: (abuseCase: AbuseCase) => void
}

export function AbuseCaseDialog({
  threatModelId,
  open,
  onOpenChange,
  abuseCase,
  defaultUseCaseId,
  onSaved,
}: AbuseCaseDialogProps) {
  if (!open) return null
  // Mounted only while open, so the form starts fresh every time.
  return (
    <AbuseCaseForm
      key={abuseCase?.id ?? 'new'}
      threatModelId={threatModelId}
      abuseCase={abuseCase}
      defaultUseCaseId={defaultUseCaseId}
      onClose={() => onOpenChange(false)}
      onSaved={onSaved}
    />
  )
}

interface AbuseCaseFormProps {
  threatModelId: string
  abuseCase?: AbuseCase
  defaultUseCaseId?: number
  onClose: () => void
  onSaved?: (abuseCase: AbuseCase) => void
}

function AbuseCaseForm({ threatModelId, abuseCase, defaultUseCaseId, onClose, onSaved }: AbuseCaseFormProps) {
  const { t } = useTranslation(['threat-models', 'common'])
  const createMutation = useCreateAbuseCase(threatModelId)
  const updateMutation = useUpdateAbuseCase(threatModelId)
  const { data: useCases = [] } = useUseCases(threatModelId)
  const { data: personas = [] } = useThreatPersonas(threatModelId)
  const isSaving = createMutation.isPending || updateMutation.isPending

  const [form, setForm] = useState<AbuseCaseFormState>(() => initialAbuseCaseForm(abuseCase, defaultUseCaseId))

  const patch = (changes: Partial<AbuseCaseFormState>) => setForm((current) => ({ ...current, ...changes }))

  const handleSubmit = () => {
    if (!form.name.trim()) return
    const data = buildAbuseCaseInput(form)
    const options = {
      onSuccess: (saved: AbuseCase) => {
        toast.success(abuseCase ? t('abuseCaseForm.abuseCaseSaved') : t('abuseCaseForm.abuseCaseAdded'))
        onSaved?.(saved)
        onClose()
      },
    }
    if (abuseCase) {
      updateMutation.mutate({ abuseCaseId: abuseCase.id, data }, options)
    } else {
      createMutation.mutate(data, options)
    }
  }

  const mitigations = abuseCase?.mitigations ?? []

  return (
    <FormDialog
      title={abuseCase ? t('abuseCaseDialog.editAbuseCase') : t('abuseCaseDialog.addAbuseCase')}
      description={t('abuseCaseDialog.onlyTheNameIsRequired', { whatItIs: abuseCaseHelp() })}
      values={form}
      submitLabel={abuseCase ? t('common:save') : t('abuseCaseForm.addAbuseCase')}
      isPending={isSaving}
      canSubmit={form.name.trim() !== ''}
      error={createMutation.error ?? updateMutation.error}
      className="sm:max-w-2xl"
      onSubmit={handleSubmit}
      onClose={onClose}
    >
      <div className="space-y-1.5">
        <Label htmlFor="abuse-case-name">{t('common:name')}</Label>
        <Input
          id="abuse-case-name"
          value={form.name}
          onChange={(event) => patch({ name: event.target.value })}
          placeholder={ABUSE_CASE_EXAMPLES.name}
          autoFocus
          required
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="abuse-case-description">{t('common:description')}</Label>
        <Textarea
          id="abuse-case-description"
          value={form.description}
          onChange={(event) => patch({ description: event.target.value })}
          placeholder={ABUSE_CASE_EXAMPLES.description}
          rows={3}
        />
      </div>

      <div className="space-y-1.5">
        {/* The spec's `abuser`: the same threat actor list as a threat's, minus free text. */}
        <Label htmlFor="abuse-case-abuser">{t('abuseCaseForm.threatActor')}</Label>
        <ActorPicker
          id="abuse-case-abuser"
          threatModelId={threatModelId}
          personas={personas}
          value={{ actorPersona: form.abuserId, threatActorText: '' }}
          onChange={(actor) => patch({ abuserId: actor.actorPersona })}
          allowCustomText={false}
        />
      </div>

      <div className="space-y-1.5">
        <Label>{t('abuseCaseForm.useCases')}</Label>
        <MultiSelectCombobox
          options={useCases.map((useCase) => ({ value: String(useCase.id), label: useCase.name }))}
          selected={form.useCaseIds.map(String)}
          onChange={(selected) => patch({ useCaseIds: selected.map(Number) })}
          placeholder={t('abuseCaseForm.addAUseCase')}
          searchPlaceholder={t('abuseCaseForm.searchUseCases')}
          emptyMessage={t('abuseCaseForm.noUseCaseMatches')}
        />
      </div>

      <ComponentFlowPicker
        threatModelId={threatModelId}
        componentIds={form.componentIds}
        flowIds={form.flowIds}
        onChange={(selection) => patch(selection)}
      />

      <StringListEditor
        label={t('abuseCaseForm.preconditions')}
        rows={form.preconditions}
        onChange={(preconditions) => patch({ preconditions })}
        addLabel={t('abuseCaseForm.addPrecondition')}
        placeholders={ABUSE_CASE_EXAMPLES.preconditions}
      />
      <FlowStepsEditor
        label={t('abuseCaseForm.mainFlow')}
        steps={form.mainFlow}
        onChange={(mainFlow) => patch({ mainFlow })}
        placeholders={ABUSE_CASE_EXAMPLES.mainFlow}
      />
      <StringListEditor
        label={t('abuseCaseForm.detectionOpportunities')}
        rows={form.detectionOpportunities}
        onChange={(detectionOpportunities) => patch({ detectionOpportunities })}
        addLabel={t('abuseCaseForm.addDetectionOpportunity')}
        placeholders={ABUSE_CASE_EXAMPLES.detectionOpportunities}
      />

      {mitigations.length > 0 && (
        <div className="space-y-1" data-testid="abuse-case-mitigations">
          <div className="text-sm font-medium">{t('abuseCaseForm.controlsNamedByTheImportedFile')}</div>
          <p className="text-sm text-muted-foreground">
            {mitigations.map((mitigation) => `${mitigation.displayNumber} ${mitigation.name}`).join(', ')}
          </p>
        </div>
      )}
    </FormDialog>
  )
}
