import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { CopyLinkButton } from '@/components/shared/CopyLinkButton'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { ListState } from '@/features/organization/components/ListState'
import { usePortfolioItems } from '@/features/portfolio/api/portfolio'
import { useItemScope } from '@/features/portfolio/lib/use-item-scope'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'
import { useRequirements, useThreatsWithoutRequirement } from '../../api/requirements'
import { ControlDrawer } from '../controls/ControlDrawer'
import { WaitingApprovals } from '../WaitingApprovals'
import { AddToPlanDialog } from './AddToPlanDialog'
import { RequirementDrawer } from './RequirementDrawer'
import { RequirementFormDialog } from './RequirementFormDialog'
import {
  filterChips,
  filterRequirements,
  groupRequirements,
  itemShowing,
  itemSummaries,
  onItems,
  readFilters,
  writeFilters,
  type RequirementFilters,
} from './requirement-list'
import { RequirementTable } from './RequirementTable'

export function RequirementsView({ item, rowId }: { item: PortfolioItem; rowId?: string }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const [adding, setAdding] = useState(false)
  const [planning, setPlanning] = useState(false)
  const [selected, setSelected] = useState<number[]>([])
  const [openControlId, setOpenControlId] = useState<number | null>(null)
  const { data: items = [] } = usePortfolioItems()
  const filters = readFilters(searchParams)
  const hasChildren = items.some((candidate) => candidate.parent === item.id)
  const rolledUp = hasChildren && (filters.includeChildren ?? true)
  const { data: everywhere, error } = useRequirements(item.id, rolledUp)
  const itemScope = useItemScope(item)
  const requirements =
    everywhere && rolledUp ? onItems(everywhere, itemScope.covers) : everywhere

  const level = item.myLevels?.verifications
  const canWrite = level === 'write' || level === 'approve'
  const base = `/portfolio/${item.id}/verifications/requirements`
  const query = searchParams.size ? `?${searchParams}` : ''
  const change = (changes: Partial<RequirementFilters>) =>
    setSearchParams(writeFilters(searchParams, changes), { replace: true })

  const shown = requirements && filterRequirements(requirements, filters)
  const openId = Number(rowId) > 0 ? Number(rowId) : undefined

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {filterChips(requirements ?? [], filters.showClosed).map((chip) => {
          const active =
            filters.source === chip.source && filters.frameworkId === chip.frameworkId
          return (
            <Button
              key={chip.key}
              size="sm"
              variant={active ? 'default' : 'outline'}
              aria-pressed={active}
              onClick={() => change({ source: chip.source, frameworkId: chip.frameworkId })}
            >
              {chip.label} ({chip.count})
            </Button>
          )
        })}
      </div>
      <div className="flex flex-wrap items-center gap-4">
        {hasChildren && (
          <Toggle
            label="Include child items"
            checked={rolledUp}
            onChange={(includeChildren) => {
              setSelected([])
              change({ includeChildren })
            }}
          />
        )}
        <Toggle
          label="Gaps only"
          checked={filters.gapsOnly}
          onChange={(gapsOnly) => change({ gapsOnly })}
        />
        <Toggle
          label="Show closed"
          checked={filters.showClosed}
          onChange={(showClosed) => change({ showClosed })}
        />
        <div className="ml-auto flex items-center gap-2">
          <CopyLinkButton path={itemScope.linkTo(base)} />
          {canWrite && selected.length > 0 && !rolledUp && (
            <Button variant="outline" onClick={() => setPlanning(true)}>
              Add to plan ({selected.length})
            </Button>
          )}
          {canWrite && (
            <Button onClick={() => setAdding(true)}>
              <Plus className="mr-1 h-4 w-4" />
              Requirement
            </Button>
          )}
        </div>
      </div>
      {level !== 'invisible' && <WaitingApprovals item={item} includeChildren={rolledUp} />}
      {!requirements || !shown ? (
        <ListState error={error} />
      ) : (
        <>
          <ul className="text-sm text-muted-foreground">
            {itemSummaries(requirements).map((summary) => (
              <li key={summary.portfolioItem}>
                <span className="font-medium text-foreground">{summary.name}:</span>{' '}
                {summary.summary}
              </li>
            ))}
          </ul>
          {shown.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {requirements.length ? 'No requirements match these filters.' : 'No requirements yet.'}
            </p>
          ) : (
            <RequirementTable
              groups={groupRequirements(shown)}
              item={item}
              rolledUp={rolledUp}
              hrefOf={(requirement) => {
                const itemId = itemShowing(requirement, item)
                return itemId === item.id
                  ? `${base}/${requirement.id}${query}`
                  : `/portfolio/${itemId}/verifications/requirements/${requirement.id}`
              }}
              selection={
                canWrite && !rolledUp ? { selected, onChange: setSelected } : undefined
              }
            />
          )}
        </>
      )}
      {!rolledUp && <ThreatsWithoutRequirementLine item={item} />}
      {adding && (
        <RequirementFormDialog portfolioItemId={item.id} onClose={() => setAdding(false)} />
      )}
      {planning && (
        <AddToPlanDialog
          portfolioItemId={item.id}
          tests={selected.map((id) => ({ portfolioItem: item.id, requirements: [id] }))}
          onAdded={() => {
            setSelected([])
            setPlanning(false)
          }}
          onClose={() => setPlanning(false)}
        />
      )}
      {openId && (
        <RequirementDrawer
          key={openId}
          requirementId={openId}
          item={item}
          acrossItems={
            rolledUp
              ? (requirements?.find((requirement) => requirement.id === openId)?.statuses ?? [])
              : []
          }
          onOpenControl={setOpenControlId}
          onClose={() => navigate(`${base}${query}`)}
        />
      )}
      {openControlId !== null && (
        <ControlDrawer
          controlId={openControlId}
          viewedFromItemId={item.id}
          onClose={() => setOpenControlId(null)}
        />
      )}
    </div>
  )
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <Label className="flex items-center gap-2 font-normal">
      <Checkbox checked={checked} onCheckedChange={(value) => onChange(value === true)} />
      {label}
    </Label>
  )
}

/** "No requirement: T4 (triaged Accept) · 2 threats not triaged yet" */
function ThreatsWithoutRequirementLine({ item }: { item: PortfolioItem }) {
  const level = item.myLevels?.threatModels
  const { data } = useThreatsWithoutRequirement(item.id, !!level && level !== 'invisible')
  if (!data || (data.setAside.length === 0 && data.notTriaged === 0)) return null
  const triageWords = { accept: 'Accept', delegate: 'Delegate', eliminate: 'Eliminate' }

  return (
    <p className="text-sm text-muted-foreground">
      No requirement:{' '}
      {data.setAside.map((threat) => (
        <span key={threat.id}>
          <Link
            className="underline-offset-4 hover:underline"
            to={`/threat-models/${threat.threatModel}/threats/${threat.displayNumber}`}
          >
            {threat.displayNumber}
          </Link>{' '}
          (triaged {triageWords[threat.triageStatus]}) ·{' '}
        </span>
      ))}
      {data.notTriaged === 1 ? '1 threat' : `${data.notTriaged} threats`} not triaged yet
    </p>
  )
}
