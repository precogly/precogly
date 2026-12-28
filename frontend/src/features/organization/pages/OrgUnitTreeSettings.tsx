/** Settings, OU tree. */

import { useState } from 'react'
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

const SUGGESTED_TYPES = ['Department', 'Team']

type OpenDialog =
  | { kind: 'add' }
  | { kind: 'types' }
  | { kind: 'edit' | 'move' | 'delete'; unit: OrgUnit }
  | null

export function OrgUnitTreeSettings() {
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
        title="OU tree"
        types={types.data}
        hasNodes={units.data.some((node) => node.parent !== null)}
        addLabel="Add OU"
        onAdd={() => setDialog({ kind: 'add' })}
        onEditTypes={() => setDialog({ kind: 'types' })}
      />

      <TreeTable
        nameHeader="OU"
        nodes={units.data}
        columns={[
          {
            header: 'Type',
            cell: (unit) => (unit.parent === null ? 'Root' : (unit.typeName ?? '-')),
          },
          { header: 'Members', cell: (unit) => unit.memberCount },
          {
            header: 'Has access to',
            cell: (unit) => unit.items?.map((item) => item.name).join(', ') || '-',
          },
        ]}
        onEdit={(unit) => setDialog({ kind: 'edit', unit })}
        onMove={(unit) => setDialog({ kind: 'move', unit })}
        onDelete={(unit) => setDialog({ kind: 'delete', unit })}
      />

      {(dialog?.kind === 'add' || dialog?.kind === 'edit') && (
        <OrgUnitFormDialog
          unit={dialog.kind === 'edit' ? dialog.unit : undefined}
          units={units.data}
          types={types.data}
          onClose={close}
        />
      )}
      {dialog?.kind === 'types' && (
        <EditTypesDialog
          title="OU types"
          types={types.data}
          suggestedNames={SUGGESTED_TYPES}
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
                toast.success(`Deleted ${dialog.unit.name}`)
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
