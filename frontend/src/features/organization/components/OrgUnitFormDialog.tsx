import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { useCreateOrgUnit, useUpdateOrgUnit } from '@/features/organization/api/organizations'
import {
  firstTypeUnder,
  parentChoices,
  typesUnderParent,
} from '@/features/organization/lib/tree-choices'
import type { NodeType, OrgUnit } from '@/features/organization/types/organization'
import { ExternalReferences } from '@/features/references/components/ExternalReferences'
import { ChoiceField, NONE } from './ChoiceField'
import { FormDialog } from './FormDialog'
import { TextField } from './TextField'

/** Adds an OU, under `parent` if given, or edits `unit`. The root OU has only a name and a code. */
export function OrgUnitFormDialog({
  unit,
  parent,
  units,
  types,
  onClose,
}: {
  unit?: OrgUnit
  parent?: OrgUnit
  units: OrgUnit[]
  types: NodeType[]
  onClose: () => void
}) {
  const { t } = useTranslation(['organization', 'common'])
  const createOrgUnit = useCreateOrgUnit()
  const updateOrgUnit = useUpdateOrgUnit()
  const saving = unit ? updateOrgUnit : createOrgUnit
  const isRoot = unit !== undefined && unit.parent === null
  const rootId = units.find((other) => other.parent === null)?.id

  const [name, setName] = useState(unit?.name ?? '')
  const [code, setCode] = useState(unit?.code ?? '')
  const [parentId, setParentId] = useState<number | null>(
    unit ? unit.parent : (parent?.id ?? rootId ?? null)
  )
  const [typeId, setTypeId] = useState<number | null>(
    parent ? firstTypeUnder(types, units, parent.id) : (unit?.type ?? null)
  )

  const allowedTypes = typesUnderParent(types, units, parentId)
  const typeChoices = [
    { value: NONE, label: t('orgUnitFormDialog.noType') },
    ...allowedTypes.map((type) => ({ value: String(type.id), label: type.name })),
  ]
  const parents = parentChoices(units, types, unit ? { id: unit.id, type: null } : undefined)

  const changeParent = (value: string) => {
    const nextParentId = Number(value)
    setParentId(nextParentId)
    const stillAllowed = typesUnderParent(types, units, nextParentId)
    if (!stillAllowed.some((type) => type.id === typeId)) setTypeId(null)
  }

  const submit = () => {
    const details = { name: name.trim(), code: code.trim() }
    const place = { parent: parentId, type: typeId }
    const done = {
      onSuccess: () => {
        toast.success(unit ? t('orgUnitFormDialog.ouSaved') : t('orgUnitFormDialog.added', { name: details.name }))
        onClose()
      },
    }
    if (!unit) {
      createOrgUnit.mutate({ ...details, ...place }, done)
    } else {
      updateOrgUnit.mutate({ id: unit.id, data: isRoot ? details : { ...details, ...place } }, done)
    }
  }

  return (
    <FormDialog
      values={{ name, code, parentId, typeId }}
      title={unit ? t('orgUnitFormDialog.edit', { name: unit.name }) : t('orgUnitFormDialog.addOu')}
      submitLabel={unit ? t('common:save') : t('orgUnitFormDialog.addOu')}
      isPending={saving.isPending}
      canSubmit={Boolean(name.trim())}
      error={saving.error}
      extra={unit && <ExternalReferences subject={{ orgUnit: unit.id }} canEdit />}
      onSubmit={submit}
      onClose={onClose}
    >
      <TextField
        label={t('common:name')}
        value={name}
        onChange={(event) => setName(event.target.value)}
        maxLength={255}
        required
      />
      {!isRoot && (
        <>
          <ChoiceField
            label={t('common:type')}
            value={typeId === null ? NONE : String(typeId)}
            choices={typeChoices}
            onChange={(value) => setTypeId(value === NONE ? null : Number(value))}
          />
          <ChoiceField
            label={t('orgUnitFormDialog.parent')}
            value={String(parentId)}
            choices={parents.map(({ node, depth }) => ({
              value: String(node.id),
              label: node.name,
              depth,
            }))}
            onChange={changeParent}
          />
        </>
      )}
      <TextField
        label={t('orgUnitFormDialog.code')}
        hint={t('common:optional')}
        value={code}
        onChange={(event) => setCode(event.target.value)}
      />
    </FormDialog>
  )
}
