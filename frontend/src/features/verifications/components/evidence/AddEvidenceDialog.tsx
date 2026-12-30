import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { ChoiceField, NONE } from '@/features/organization/components/ChoiceField'
import { FormDialog } from '@/features/organization/components/FormDialog'
import { LinksInput } from '@/features/organization/components/LinksInput'
import type { WebLink } from '@/features/portfolio/types/portfolio'
import { useControls } from '../../api/controls'
import {
  useAddEvidence,
  useCoverableRequirements,
  useEditEvidence,
  useEvidence,
  useEvidenceList,
} from '../../api/evidence'
import type { Evidence } from '../../types/evidence'
import { requirementLabel } from '../format'
import { CheckList } from './CheckList'

interface AddEvidenceDialogProps {
  portfolioItemId: number
  controls?: number[]
  requirements?: number[]
  /** An existing record: a plan's open test, or evidence that waits for review. */
  test?: number
  onClose: () => void
}

export function AddEvidenceDialog({ test, ...props }: AddEvidenceDialogProps) {
  const { t } = useTranslation(['verifications', 'common'])
  const { data: record, error } = useEvidence(test)
  if (test && !record) {
    return (
      <FormDialog
        title={t('addEvidenceDialog.evidence')}
        submitLabel={t('common:save')}
        isPending
        error={error}
        onSubmit={() => {}}
        onClose={props.onClose}
      >
        {!error && <p className="text-sm text-muted-foreground">{t('addEvidenceDialog.loading')}</p>}
      </FormDialog>
    )
  }
  return <EvidenceForm {...props} record={record} />
}

function EvidenceForm({
  portfolioItemId,
  controls: givenControls = [],
  requirements: givenRequirements = [],
  record,
  onClose,
}: Omit<AddEvidenceDialogProps, 'test'> & { record?: Evidence }) {
  const { t } = useTranslation(['verifications', 'common'])
  const [text, setText] = useState(record?.text ?? '')
  const [links, setLinks] = useState<WebLink[]>(record?.links ?? [])
  const [controlIds, setControlIds] = useState(givenControls)
  const [requirementIds, setRequirementIds] = useState(givenRequirements)
  const [testId, setTestId] = useState(NONE)
  const addEvidence = useAddEvidence()
  const editEvidence = useEditEvidence()

  // Ticking requirements from a control reads as if it links the two, and it doesn't.
  const startsFromControl = givenControls.length > 0
  const { data: controls = [] } = useControls(portfolioItemId, false)
  const { data: requirements = [] } = useCoverableRequirements(portfolioItemId)
  const firstSubject = givenControls[0]
    ? `control=${givenControls[0]}`
    : givenRequirements[0]
      ? `requirement=${givenRequirements[0]}`
      : null
  const { data: openTests = [] } = useEvidenceList(
    record || !firstSubject
      ? null
      : `${firstSubject}&portfolio_item=${portfolioItemId}&state=open`
  )

  const filledLinks = links
    .map((link) => ({ label: link.label?.trim() ?? '', url: link.url.trim() }))
    .filter((link) => link.url)
  const existingId = record?.id ?? (testId === NONE ? undefined : Number(testId))
  const coversSomething = controlIds.length + requirementIds.length > 0
  const canSubmit =
    (text.trim() !== '' || filledLinks.length > 0) && (existingId !== undefined || coversSomething)

  const callbacks = {
    onSuccess: () => {
      toast.success(record?.state === 'awaiting-review' ? t('evidenceForm.evidenceSaved') : t('evidenceForm.evidenceAdded'))
      onClose()
    },
  }
  const submit = () => {
    const content = { text: text.trim(), links: filledLinks }
    if (existingId !== undefined) {
      editEvidence.mutate({ id: existingId, ...content }, callbacks)
    } else {
      addEvidence.mutate(
        {
          portfolioItem: portfolioItemId,
          ...content,
          controls: controlIds,
          requirements: requirementIds,
        },
        callbacks
      )
    }
  }

  const title = !record ? t('evidenceForm.addEvidence') : record.state === 'open' ? t('evidenceForm.recordResult') : t('evidenceForm.editEvidence')
  const mustShow = controls.filter((control) => controlIds.includes(control.id))
  const mustShowRequirements = requirements.filter((row) => requirementIds.includes(row.id))

  return (
    <FormDialog
      values={{ text, links, controlIds, requirementIds, testId }}
      title={title}
      description={record?.plan ? `${record.planName} · ${record.name}` : undefined}
      submitLabel={record ? t('common:save') : t('evidenceForm.addEvidence')}
      isPending={addEvidence.isPending || editEvidence.isPending}
      canSubmit={canSubmit}
      error={addEvidence.error ?? editEvidence.error}
      className="sm:max-w-2xl"
      onSubmit={submit}
      onClose={onClose}
    >
      {record ? (
        <p className="text-sm text-muted-foreground">
          {record.targets.length
            ? t('evidenceForm.for', { map: record.targets.map((target) => `${target.label} ${target.name}`).join(', ') })
            : t('evidenceForm.exploratoryTest')}
        </p>
      ) : (
        (mustShow.length > 0 || mustShowRequirements.length > 0) && (
          <div className="space-y-1 rounded-md bg-muted p-3 text-sm">
            <p className="font-medium">{t('evidenceForm.mustShow')}</p>
            {mustShowRequirements.map((row) => (
              <p key={row.id}>
                {requirementLabel({ code: row.code, framework: row.frameworkName })} {row.name}
              </p>
            ))}
            {mustShow.map((control) => (
              <p key={control.id}>
                {control.displayNumber} {control.description || control.name}
              </p>
            ))}
          </div>
        )
      )}
      {openTests.length > 0 && (
        <ChoiceField
          label={t('evidenceForm.planOptional')}
          value={testId}
          choices={[
            { value: NONE, label: t('common:none') },
            ...openTests.map((openTest) => ({
              value: String(openTest.id),
              label: `${openTest.planName} › ${openTest.name}`,
            })),
          ]}
          onChange={setTestId}
        />
      )}
      <div className="space-y-2">
        <Label htmlFor="evidence-text">{t('evidenceForm.whatThisShows')}</Label>
        <Textarea
          id="evidence-text"
          rows={4}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </div>
      <LinksInput links={links} onChange={setLinks} />
      {!record && testId === NONE && (
        <details>
          <summary className="cursor-pointer text-sm font-medium">
            {startsFromControl
              ? t('addEvidenceDialog.coversControls', { count: controlIds.length })
              : t('addEvidenceDialog.coversControlsAndRequirements', {
                  controls: t('addEvidenceDialog.controls', { count: controlIds.length }),
                  requirements: t('addEvidenceDialog.requirements', {
                    count: requirementIds.length,
                  }),
                })}
          </summary>
          <div className="mt-3 space-y-4">
            <CheckList
              legend={t('common:controls')}
              choices={controls
                .filter((control) => control.portfolioItem === portfolioItemId)
                .map((control) => ({
                  id: control.id,
                  label: `${control.displayNumber} ${control.name}`,
                }))}
              selected={controlIds}
              onChange={setControlIds}
            />
            {!startsFromControl && (
              <CheckList
                legend={t('evidenceForm.requirements')}
                choices={requirements.map((row) => ({
                  id: row.id,
                  label: `${requirementLabel({ code: row.code, framework: row.frameworkName })} ${row.name}`,
                }))}
                selected={requirementIds}
                onChange={setRequirementIds}
              />
            )}
          </div>
        </details>
      )}
      <p className="text-xs text-muted-foreground">
        {t('evidenceForm.writeSomethingAddALinkOr')}
      </p>
    </FormDialog>
  )
}
