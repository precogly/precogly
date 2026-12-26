/** Settings, Portfolio tree. The only place items are created. */

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useOrgUnits } from '@/features/organization/api/organizations'
import { ConfirmDialog } from '@/features/organization/components/ConfirmDialog'
import { EditTypesDialog } from '@/features/organization/components/EditTypesDialog'
import { ListState } from '@/features/organization/components/ListState'
import { ItemPacksCell } from '@/features/organization/components/ItemPacksCell'
import { ItemPacksDialog } from '@/features/organization/components/ItemPacksDialog'
import { MoveDialog } from '@/features/organization/components/MoveDialog'
import { PortfolioItemFormDialog } from '@/features/organization/components/PortfolioItemFormDialog'
import { SettingsPageHeader } from '@/features/organization/components/SettingsPageHeader'
import { TreeTable } from '@/features/organization/components/TreeTable'
import { TypesLine } from '@/features/organization/components/TypesLine'
import { useItemFrameworks, useItemPacks } from '@/features/libraries/api/item-packs'
import {
  useDeletePortfolioItem,
  useManagedPortfolioItems,
  usePortfolioItemTypes,
  useSavePortfolioItemTypes,
  useUpdatePortfolioItem,
} from '@/features/portfolio/api/portfolio'
import { CRITICALITY_LABELS, type PortfolioItem } from '@/features/portfolio/types/portfolio'

type OpenDialog =
  | { kind: 'add' }
  | { kind: 'types' }
  | { kind: 'edit' | 'details' | 'move' | 'delete'; item: PortfolioItem }
  | null

export function PortfolioTreeSettings() {
  const items = useManagedPortfolioItems()
  const types = usePortfolioItemTypes()
  const units = useOrgUnits()
  const itemPacks = useItemPacks()
  const itemFrameworks = useItemFrameworks()
  const saveTypes = useSavePortfolioItemTypes()
  const moveItem = useUpdatePortfolioItem()
  const deleteItem = useDeletePortfolioItem()
  const [dialog, setDialog] = useState<OpenDialog>(null)

  if (!items.data || !types.data || !units.data) {
    return <ListState error={items.error ?? types.error ?? units.error} />
  }

  const close = () => {
    setDialog(null)
    saveTypes.reset()
    moveItem.reset()
    deleteItem.reset()
  }

  return (
    <div className="space-y-4">
      <SettingsPageHeader
        title="Portfolio tree"
        description={<TypesLine types={types.data} onEdit={() => setDialog({ kind: 'types' })} />}
        actions={
          <Button onClick={() => setDialog({ kind: 'add' })}>
            <Plus className="mr-1 h-4 w-4" />
            Add item
          </Button>
        }
      />

      <TreeTable
        nameHeader="Item"
        nodes={items.data}
        columns={[
          {
            header: 'Type',
            cell: (item) => (item.parent === null ? 'Organization' : (item.typeName ?? '-')),
          },
          { header: 'Owning OU', cell: (item) => item.owningOrgUnitName },
          {
            header: 'Library packs',
            cell: (item) => <ItemPacksCell item={item} rows={itemPacks.data ?? []} />,
          },
          {
            header: 'Frameworks',
            cell: (item) => <ItemPacksCell item={item} rows={itemFrameworks.data ?? []} />,
          },
          {
            header: 'Criticality',
            cell: (item) => (item.criticality ? CRITICALITY_LABELS[item.criticality] : '-'),
          },
        ]}
        onEdit={(item) => setDialog({ kind: 'edit', item })}
        onMove={(item) => setDialog({ kind: 'move', item })}
        onDelete={(item) => setDialog({ kind: 'delete', item })}
      />

      {dialog?.kind === 'edit' && (
        <ItemPacksDialog
          item={dialog.item}
          onEditDetails={() => setDialog({ kind: 'details', item: dialog.item })}
          onClose={close}
        />
      )}
      {(dialog?.kind === 'add' || dialog?.kind === 'details') && (
        <PortfolioItemFormDialog
          item={dialog.kind === 'details' ? dialog.item : undefined}
          items={items.data}
          types={types.data}
          units={units.data}
          onAdded={(item) => setDialog({ kind: 'edit', item })}
          onClose={close}
        />
      )}
      {dialog?.kind === 'types' && (
        <EditTypesDialog
          title="Portfolio types"
          types={types.data}
          save={saveTypes}
          onClose={close}
        />
      )}
      {dialog?.kind === 'move' && (
        <MoveDialog
          node={dialog.item}
          nodes={items.data}
          types={types.data}
          move={moveItem}
          onClose={close}
        />
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmDialog
          title={`Delete ${dialog.item.name}?`}
          description="This can't be undone."
          confirmLabel="Delete"
          isPending={deleteItem.isPending}
          error={deleteItem.error}
          onConfirm={() =>
            deleteItem.mutate(dialog.item.id, {
              onSuccess: () => {
                toast.success(`Deleted ${dialog.item.name}`)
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
