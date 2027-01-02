/** Settings, OU tree. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import {
  useDeleteOrgUnit,
  useOrgUnitDeletePreview,
  useOrgUnits,
  useOrgUnitTypes,
  useSaveOrgUnitTypes,
  useUpdateOrgUnit,
} from '@/features/organization/api/organizations'
import { DeleteNodeDialog } from '@/features/organization/components/DeleteNodeDialog'
import { EditTypesDialog } from '@/features/organization/components/EditTypesDialog'
import { ListState } from '@/features/organization/components/ListState'
import { MoveDialog } from '@/features/organization/components/MoveDialog'
import { OrgUnitFormDialog } from '@/features/organization/components/OrgUnitFormDialog'
import { TreePageHeader } from '@/features/organization/components/TreePageHeader'
import { TreeTable } from '@/features/organization/components/TreeTable'
import type { OrgUnit } from '@/features/organization/types/organization'
import { orgUnitDeleteLines } from '@/features/organization/lib/what-goes'
import { firstTypeUnder } from '@/features/organization/lib/tree-choices'

type OpenDialog =
  | { kind: 'add'; parent?: OrgUnit }
  | { kind: 'types' }
  | { kind: 'edit' | 'move' | 'delete'; unit: OrgUnit }
  | null

export function OrgUnitTreeSettings() {
  const { t } = useTranslation(['organization', 'common'])
  const units = useOrgUnits()
  const types = useOrgUnitTypes()
  const saveTypes = useSaveOrgUnitTypes()
  const moveUnit = useUpdateOrgUnit()
  const deleteUnit = useDeleteOrgUnit()
  const [dialog, setDialog] = useState<OpenDialog>(null)
  const deletePreview = useOrgUnitDeletePreview(
    dialog?.kind === 'delete' ? dialog.unit.id : undefined
  )

  if (!units.data || !types.data) return <ListState error={units.error ?? types.error} />

  const close = () => {
    setDialog(null)
    saveTypes.reset()
    moveUnit.reset()
    deleteUnit.reset()
  }

  return (
    <div className="space-y-4">
      <TreePageHeader
        tree="org-units"
        title={t('orgUnitTreeSettings.ouTree')}
        types={types.data}
        hasNodes={units.data.some((node) => node.parent !== null)}
        addLabel={t('orgUnitTreeSettings.addOu')}
        onAdd={() => setDialog({ kind: 'add' })}
        onEditTypes={() => setDialog({ kind: 'types' })}
      />

      <TreeTable
        nameHeader="OU"
        nodes={units.data}
        columns={[
          {
            header: t('common:type'),
            cell: (unit) => (unit.parent === null ? t('orgUnitTreeSettings.root') : (unit.typeName ?? '-')),
          },
          { header: t('orgUnitTreeSettings.members'), cell: (unit) => unit.memberCount },
          {
            header: t('orgUnitTreeSettings.hasAccessTo'),
            cell: (unit) => unit.items?.map((item) => item.name).join(', ') || '-',
          },
        ]}
        addUnderLabel={(unit) => t('orgUnitTreeSettings.addUnder', { name: unit.name })}
        canAddUnder={(unit) => firstTypeUnder(types.data, units.data, unit.id) !== null}
        onAddUnder={(unit) => setDialog({ kind: 'add', parent: unit })}
        onEdit={(unit) => setDialog({ kind: 'edit', unit })}
        onMove={(unit) => setDialog({ kind: 'move', unit })}
        onDelete={(unit) => setDialog({ kind: 'delete', unit })}
      />

      {(dialog?.kind === 'add' || dialog?.kind === 'edit') && (
        <OrgUnitFormDialog
          unit={dialog.kind === 'edit' ? dialog.unit : undefined}
          parent={dialog.kind === 'add' ? dialog.parent : undefined}
          units={units.data}
          types={types.data}
          onClose={close}
        />
      )}
      {dialog?.kind === 'types' && (
        <EditTypesDialog
          title={t('orgUnitTreeSettings.ouTypes')}
          types={types.data}
          suggestedNames={[t('orgUnitTreeSettings.department'), t('orgUnitTreeSettings.team')]}
          save={saveTypes}
          onClose={close}
        />
      )}
      {dialog?.kind === 'move' && (
        <MoveDialog
          node={dialog.unit}
          nodes={units.data}
          types={types.data}
          move={moveUnit}
          onClose={close}
        />
      )}
      {dialog?.kind === 'delete' && (
        <DeleteNodeDialog
          name={dialog.unit.name}
          lines={deletePreview.data && orgUnitDeleteLines(deletePreview.data)}
          previewError={deletePreview.error}
          isPending={deleteUnit.isPending}
          error={deleteUnit.error}
          onConfirm={() =>
            deleteUnit.mutate(dialog.unit.id, {
              onSuccess: () => {
                toast.success(t('orgUnitTreeSettings.deleted', { name: dialog.unit.name }))
                close()
              },
            })
          }
          onClose={close}
        />
      )}
    </div>
  )
}
