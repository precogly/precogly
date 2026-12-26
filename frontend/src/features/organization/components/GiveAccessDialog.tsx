import { useState } from 'react'
import { toast } from 'sonner'
import type { OrgUnit } from '@/features/organization/types/organization'
import { useGiveAccess } from '@/features/portfolio/api/portfolio'
import type { OrgUnitAccess, PortfolioItem } from '@/features/portfolio/types/portfolio'
import { treeRows } from '@/lib/tree'
import { ChoiceField } from './ChoiceField'
import { FormDialog } from './FormDialog'

export function GiveAccessDialog({
  items,
  units,
  accesses,
  onClose,
}: {
  items: PortfolioItem[]
  units: OrgUnit[]
  accesses: OrgUnitAccess[]
  onClose: () => void
}) {
  const giveAccess = useGiveAccess()
  const [itemId, setItemId] = useState('')
  const [unitId, setUnitId] = useState('')

  const item = items.find((other) => String(other.id) === itemId)
  const hasAccess = new Set(
    accesses.filter((access) => access.portfolioItem === item?.id).map((access) => access.orgUnit)
  )
  if (item) hasAccess.add(item.owningOrgUnit)
  const unit = units.find((other) => String(other.id) === unitId && !hasAccess.has(other.id))

  const submit = () => {
    if (!item || !unit) return
    giveAccess.mutate(
      { portfolioItem: item.id, orgUnit: unit.id },
      {
        onSuccess: () => {
          toast.success(`${unit.name} now has access to ${item.name}`)
          onClose()
        },
      }
    )
  }

  return (
    <FormDialog
      title="Give access"
      submitLabel="Give access"
      isPending={giveAccess.isPending}
      canSubmit={Boolean(item && unit)}
      error={giveAccess.error}
      onSubmit={submit}
      onClose={onClose}
    >
      <ChoiceField
        label="Portfolio item"
        value={itemId}
        placeholder="Choose an item"
        choices={treeRows(items).map(({ node, depth }) => ({
          value: String(node.id),
          label: node.name,
          depth,
        }))}
        onChange={setItemId}
      />
      <ChoiceField
        label="OU"
        value={unit ? unitId : ''}
        placeholder="Choose an OU"
        choices={treeRows(units)
          .filter(({ node }) => !hasAccess.has(node.id))
          .map(({ node, depth }) => ({ value: String(node.id), label: node.name, depth }))}
        onChange={setUnitId}
      />
      {item && unit && (
        <p className="text-sm text-muted-foreground">
          {unit.name} members get their own levels on {item.name} and anything below it.
        </p>
      )}
    </FormDialog>
  )
}
