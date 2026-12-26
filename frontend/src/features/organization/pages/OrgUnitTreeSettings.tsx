/** Settings, OU tree. */

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  useDeleteOrgUnit,
  useOrgUnits,
  useOrgUnitTypes,
  useSaveOrgUnitTypes,
  useUpdateOrgUnit,
} from '@/features/organization/api/organizations'
import { ConfirmDialog } from '@/features/organization/components/ConfirmDialog'
import { EditTypesDialog } from '@/features/organization/components/EditTypesDialog'
import { ListState } from '@/features/organization/components/ListState'
import { MoveDialog } from '@/features/organization/components/MoveDialog'
import { OrgUnitFormDialog } from '@/features/organization/components/OrgUnitFormDialog'
import { SettingsPageHeader } from '@/features/organization/components/SettingsPageHeader'
import { TreeTable } from '@/features/organization/components/TreeTable'
import { TypesLine } from '@/features/organization/components/TypesLine'
import type { OrgUnit } from '@/features/organization/types/organization'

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

  if (!units.data || !types.data) return <ListState error={units.error ?? types.error} />

  const close = () => {
    setDialog(null)
    saveTypes.reset()
    moveUnit.reset()
    deleteUnit.reset()
  }

  return (
    <div className="space-y-4">
      <SettingsPageHeader
        title="OU tree"
        description={<TypesLine types={types.data} onEdit={() => setDialog({ kind: 'types' })} />}
        actions={
          <Button onClick={() => setDialog({ kind: 'add' })}>
            <Plus className="mr-1 h-4 w-4" />
            Add OU
          </Button>
        }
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
        <EditTypesDialog title="OU types" types={types.data} save={saveTypes} onClose={close} />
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
        <ConfirmDialog
          title={`Delete ${dialog.unit.name}?`}
          description="This can't be undone."
          confirmLabel="Delete"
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
