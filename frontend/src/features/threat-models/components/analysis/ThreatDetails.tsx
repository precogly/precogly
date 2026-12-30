import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FormDialog } from '@/features/organization/components/FormDialog'
import { ReadOnlyDialog } from '@/features/organization/components/ReadOnlyDialog'
import { ExternalReferences } from '@/features/references/components/ExternalReferences'
import { useThreatModel } from '../../api/threat-models'
import { useUpdateThreat } from '../../api/threats'
import type { Threat } from '../../types/threat'
import { DetailFacts, ThreatFacts } from './ThreatFacts'
import { ThreatFields } from './ThreatFields'
import { hasPlace, inputOf, valuesOf } from './threat-form'

/** Everything about one threat, to edit or only to read. */
export function ThreatDetails({
  threat,
  canEdit,
  onClose,
}: {
  threat: Threat
  canEdit: boolean
  onClose: () => void
}) {
  const { t } = useTranslation(['threat-models', 'common'])
  const threatModelId = String(threat.threatModel)
  const { data: threatModel } = useThreatModel(threatModelId)
  const [before] = useState(() => valuesOf(threat))
  const [values, setValues] = useState(before)
  const updateThreat = useUpdateThreat()

  const about = {
    title: `${threat.displayNumber} ${threat.name}`,
    copyPath: `/threat-models/${threatModelId}/threats/${threat.displayNumber}`,
    className: 'sm:max-w-[600px]',
    onClose,
  }
  const references = <ExternalReferences subject={{ threat: threat.id }} canEdit={canEdit} />

  if (!canEdit) {
    return (
      <ReadOnlyDialog {...about}>
        <div className="space-y-3 text-sm">
          <ThreatFacts threat={threat} />
          <DetailFacts threat={threat} />
        </div>
        {references}
      </ReadOnlyDialog>
    )
  }

  const save = () => {
    const data = inputOf(values, before)
    if (Object.keys(data).length === 0) return onClose()
    updateThreat.mutate({ id: threat.id, data }, { onSuccess: onClose })
  }
  return (
    <FormDialog
      values={values}
      {...about}
      submitLabel={t('common:save')}
      isPending={updateThreat.isPending}
      canSubmit={values.name.trim() !== '' && hasPlace(values)}
      error={updateThreat.error}
      onSubmit={save}
      extra={references}
    >
      <ThreatFields
        threatModelId={threatModelId}
        portfolioItemId={threatModel?.portfolioItem}
        values={values}
        knownTaxonomies={threat.taxonomyEntries}
        onChange={(changes) => setValues((current) => ({ ...current, ...changes }))}
      />
    </FormDialog>
  )
}
