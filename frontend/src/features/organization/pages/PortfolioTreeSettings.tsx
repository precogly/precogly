/** Settings, Portfolio tree. The only place items are created. */

import { useState } from 'react'
import { toast } from 'sonner'
import { useOrgUnits } from '@/features/organization/api/organizations'
import { DeleteNodeDialog } from '@/features/organization/components/DeleteNodeDialog'
import { EditTypesDialog } from '@/features/organization/components/EditTypesDialog'
import { ListState } from '@/features/organization/components/ListState'
import { ItemPacksCell } from '@/features/organization/components/ItemPacksCell'
import { ItemPacksDialog } from '@/features/organization/components/ItemPacksDialog'
import { MoveDialog } from '@/features/organization/components/MoveDialog'
import { PortfolioItemFormDialog } from '@/features/organization/components/PortfolioItemFormDialog'
import { TreePageHeader } from '@/features/organization/components/TreePageHeader'
import { TreeTable } from '@/features/organization/components/TreeTable'
import { useItemFrameworks, useItemPacks } from '@/features/libraries/api/item-packs'
import type { PackType } from '@/features/libraries/types/packs'
import {
  useDeletePortfolioItem,
  useItemDeletePreview,
  useManagedPortfolioItems,
  usePortfolioItemTypes,
  useSavePortfolioItemTypes,
  useUpdatePortfolioItem,
} from '@/features/portfolio/api/portfolio'
import { CRITICALITY_LABELS, type PortfolioItem } from '@/features/portfolio/types/portfolio'
import { itemDeleteLines } from '@/features/organization/lib/what-goes'

const SUGGESTED_TYPES = ['Product line', 'Product', 'System']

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
  const deletePreview = useItemDeletePreview(
    dialog?.kind === 'delete' ? dialog.item.id : undefined
  )

  if (!items.data || !types.data || !units.data) {
    return <ListState error={items.error ?? types.error ?? units.error} />
  }

  const close = () => {
    setDialog(null)
    saveTypes.reset()
    moveItem.reset()
    deleteItem.reset()
  }

  const packsOfType = (packType: PackType) =>
    (itemPacks.data ?? []).filter((row) => row.packType === packType)

  return (
    <div className="space-y-4">
      <TreePageHeader
        title="Portfolio tree"
        types={types.data}
        hasNodes={items.data.some((node) => node.parent !== null)}
        addLabel="Add item"
        onAdd={() => setDialog({ kind: 'add' })}
        onEditTypes={() => setDialog({ kind: 'types' })}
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
            header: 'Components',
            cell: (item) => <ItemPacksCell item={item} rows={packsOfType('components')} />,
          },
          {
            header: 'Requirements',
            cell: (item) => <ItemPacksCell item={item} rows={itemFrameworks.data ?? []} />,
          },
          {
            header: 'Taxonomies',
            cell: (item) => <ItemPacksCell item={item} rows={packsOfType('taxonomy')} />,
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
          suggestedNames={SUGGESTED_TYPES}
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
        <DeleteNodeDialog
          name={dialog.item.name}
          lines={deletePreview.data && itemDeleteLines(deletePreview.data)}
          previewError={deletePreview.error}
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
