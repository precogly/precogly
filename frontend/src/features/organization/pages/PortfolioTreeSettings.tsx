/** Settings, Portfolio tree. The only place items are created. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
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
import { firstTypeUnder } from '@/features/organization/lib/tree-choices'

type OpenDialog =
  | { kind: 'add'; parent?: PortfolioItem }
  | { kind: 'types' }
  | { kind: 'edit' | 'details' | 'move' | 'delete'; item: PortfolioItem }
  | null

export function PortfolioTreeSettings() {
  const { t } = useTranslation(['organization', 'common'])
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
        tree="portfolio-items"
        title={t('portfolioTreeSettings.portfolioTree')}
        types={types.data}
        hasNodes={items.data.some((node) => node.parent !== null)}
        addLabel={t('portfolioTreeSettings.addItem')}
        onAdd={() => setDialog({ kind: 'add' })}
        onEditTypes={() => setDialog({ kind: 'types' })}
      />

      <TreeTable
        nameHeader={t('portfolioTreeSettings.item')}
        nodes={items.data}
        columns={[
          {
            header: t('common:type'),
            cell: (item) => (item.parent === null ? t('portfolioTreeSettings.organization') : (item.typeName ?? '-')),
          },
          { header: t('portfolioTreeSettings.owningOu'), cell: (item) => item.owningOrgUnitName },
          {
            header: t('common:components'),
            cell: (item) => <ItemPacksCell item={item} rows={packsOfType('components')} />,
          },
          {
            header: t('portfolioTreeSettings.requirements'),
            cell: (item) => <ItemPacksCell item={item} rows={itemFrameworks.data ?? []} />,
          },
          {
            header: t('portfolioTreeSettings.taxonomies'),
            cell: (item) => <ItemPacksCell item={item} rows={packsOfType('taxonomy')} />,
          },
          {
            header: t('portfolioTreeSettings.criticality'),
            cell: (item) => (item.criticality ? CRITICALITY_LABELS[item.criticality] : '-'),
          },
        ]}
        addUnderLabel={(item) => t('portfolioTreeSettings.addUnder', { name: item.name })}
        canAddUnder={(item) => firstTypeUnder(types.data, items.data, item.id) !== null}
        onAddUnder={(item) => setDialog({ kind: 'add', parent: item })}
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
          parent={dialog.kind === 'add' ? dialog.parent : undefined}
          items={items.data}
          types={types.data}
          units={units.data}
          onAdded={(item) => setDialog({ kind: 'edit', item })}
          onClose={close}
        />
      )}
      {dialog?.kind === 'types' && (
        <EditTypesDialog
          title={t('portfolioTreeSettings.portfolioTypes')}
          types={types.data}
          suggestedNames={[t('portfolioTreeSettings.productLine'), t('portfolioTreeSettings.product'), t('portfolioTreeSettings.system')]}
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
                toast.success(t('portfolioTreeSettings.deleted', { name: dialog.item.name }))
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
