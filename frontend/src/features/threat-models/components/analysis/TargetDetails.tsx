import { Fragment, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { DetailedTreeNode } from '@/features/dfd-editor/components/threat-analysis/hierarchy-utils'
import { FormDialog } from '@/features/organization/components/FormDialog'
import { ReadOnlyDialog } from '@/features/organization/components/ReadOnlyDialog'
import { TextField } from '@/features/organization/components/TextField'
import { ExternalReferences } from '@/features/references/components/ExternalReferences'
import { ZONE_TYPES } from '@/types/domain'
import { useRenameTarget } from '../../api/rename-target'

/** A component, zone or flow. Only components have a link and external
 *  references. */
export function TargetDetails({
  threatModelId,
  node,
  canEdit,
  onClose,
}: {
  threatModelId: string
  node: DetailedTreeNode
  canEdit: boolean
  onClose: () => void
}) {
  const { t } = useTranslation(['threat-models', 'common'])
  const isFlow = node.kind === 'flow'
  const before = isFlow ? (node.flowName ?? '') : node.label
  const [name, setName] = useState(before)
  const rename = useRenameTarget(threatModelId)

  const about = {
    title: node.label,
    description: t(`targetDetails.${node.kind}`),
    copyPath:
      node.kind === 'component'
        ? `/threat-models/${threatModelId}/components/${node.backendId}`
        : undefined,
    onClose,
  }
  const references = node.kind === 'component' && (
    <ExternalReferences subject={{ component: node.backendId }} canEdit={canEdit} />
  )

  if (!canEdit) {
    return (
      <ReadOnlyDialog {...about}>
        <TargetFacts node={node} />
        {references}
      </ReadOnlyDialog>
    )
  }

  const save = () => {
    const newName = name.trim()
    if (newName === before) return onClose()
    rename.mutate({ type: node.kind, id: node.backendId, name: newName }, { onSuccess: onClose })
  }
  return (
    <FormDialog
      values={name}
      {...about}
      submitLabel={t('common:save')}
      isPending={rename.isPending}
      // A flow without a name goes by its two ends.
      canSubmit={isFlow || name.trim() !== ''}
      error={rename.error}
      onSubmit={save}
      extra={references}
    >
      <TextField
        label={t('common:name')}
        maxLength={255}
        value={name}
        placeholder={isFlow ? node.flowEnds : undefined}
        hint={[
          !node.isAnalysisOnly && t('targetDetails.aNewNameShowsOnTheDiagram'),
          isFlow && t('targetDetails.leaveBlankToUse', { ends: node.flowEnds }),
        ]
          .filter(Boolean)
          .join(' ')}
        onChange={(event) => setName(event.target.value)}
      />
      <TargetFacts node={node} />
    </FormDialog>
  )
}

function TargetFacts({ node }: { node: DetailedTreeNode }) {
  const { t } = useTranslation('threat-models')
  const facts: Array<[string, string | number | null | undefined]> =
    node.kind === 'component'
      ? [[t('targetDetails.technology'), node.secondaryLabel]]
      : node.kind === 'flow'
        ? [[t('targetDetails.between'), node.flowEnds]]
        : [
            [t('targetDetails.zoneType'), ZONE_TYPES.find(({ value }) => value === node.zoneType)?.label],
            [t('targetDetails.trustLevel'), node.trustLevel],
          ]
  const known = facts.filter(([, value]) => value !== undefined && value !== null)
  if (known.length === 0) return null
  return (
    <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-2 text-sm">
      {known.map(([label, value]) => (
        <Fragment key={label}>
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="min-w-0 break-words">{value}</dd>
        </Fragment>
      ))}
    </dl>
  )
}
