import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/contexts/AuthContext'
import { ListState } from '@/features/organization/components/ListState'
import { useItemScope } from '@/features/portfolio/lib/use-item-scope'
import { writeScope } from '@/features/portfolio/lib/scope'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'
import { useControls } from '../../api/controls'
import { useEvidenceList } from '../../api/evidence'
import { STOPPED_STATUSES } from '../../types/control'
import { AddToPlanDialog } from '../requirements/AddToPlanDialog'
import { WaitingApprovals } from '../WaitingApprovals'
import { AddControlDialog } from './AddControlDialog'
import { ControlDrawer } from './ControlDrawer'
import { ControlFilterBar } from './ControlFilterBar'
import { ControlTable } from './ControlTable'
import { DeleteControlsDialog } from './DeleteControlsDialog'
import {
  filterParams,
  ownerChoices,
  readFilters,
  visibleControls,
  type ControlFilters,
} from './control-filters'

export function ControlsView({ item, rowId }: { item: PortfolioItem; rowId?: string }) {
  const { t } = useTranslation(['verifications', 'common'])
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const [adding, setAdding] = useState(false)
  const [planning, setPlanning] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [selected, setSelected] = useState<number[]>([])
  const filters = readFilters(searchParams)
  const { data: allControls, error } = useControls(item.id, filters.includeChildren)
  const itemScope = useItemScope(item)
  const controls = allControls?.filter((control) => itemScope.covers(control.portfolioItem))
  const awaiting = filters.verification === 'awaiting-review'
  const { data: awaitingEvidence } = useEvidenceList(
    awaiting
      ? `portfolio_item=${item.id}&state=awaiting-review${filters.includeChildren ? '&include_children=true' : ''}`
      : null
  )

  const inheritedItemIds = new Set(item.path?.map((above) => above.id))
  const canAdd = [item.myLevels?.threatModels, item.myLevels?.verifications].some(
    (level) => level === 'write' || level === 'approve'
  )
  const canPlan = ['write', 'approve'].includes(item.myLevels?.verifications ?? '')
  const base = `/portfolio/${item.id}/verifications/controls`
  const query = searchParams.size ? `?${searchParams}` : ''
  const openControl = (controlId: number) => navigate(`${base}/${controlId}${query}`)
  const shown = controls && visibleControls(controls, filters, user?.pk, inheritedItemIds)

  const ticked = shown?.filter((control) => selected.includes(control.id)) ?? []

  const change = (changes: Partial<ControlFilters>) => {
    const next = filterParams({ ...filters, ...changes })
    setSearchParams(searchParams.has('scope') ? writeScope(next, itemScope.scope) : next, {
      replace: true,
    })
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <ControlFilterBar
          filters={filters}
          owners={ownerChoices(controls ?? [])}
          link={itemScope.linkTo(base)}
          deletedCount={
            controls?.filter(({ status }) => STOPPED_STATUSES.includes(status)).length ?? 0
          }
          onChange={change}
        />
        <div className="flex items-center gap-2">
          {ticked.length > 0 && (
            <>
              <Button variant="outline" onClick={() => setPlanning(true)}>
                {t('controlsView.addToPlan', { count: ticked.length })}
              </Button>
              <Button variant="outline" onClick={() => setDeleting(true)}>
                <Trash2 className="mr-1 h-4 w-4" />
                {t('controlsView.delete', { count: ticked.length })}
              </Button>
            </>
          )}
          {canAdd && (
            <Button onClick={() => setAdding(true)}>
              <Plus className="mr-1 h-4 w-4" />
              {t('common:control')}
            </Button>
          )}
        </div>
      </div>
      {item.myLevels?.verifications !== 'invisible' && (
        <WaitingApprovals item={item} includeChildren={filters.includeChildren} />
      )}
      {!shown ? (
        <ListState error={error} />
      ) : shown.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          {controls?.length ? t('controlsView.noControlsMatchTheseFilters') : t('controlsView.noControlsYet')}
        </p>
      ) : (
        <ControlTable
          controls={shown}
          inheritedItemIds={inheritedItemIds}
          awaitingEvidence={awaiting ? (awaitingEvidence ?? []) : undefined}
          hrefOf={(control) => `${base}/${control.id}${query}`}
          selection={canPlan ? { selected, onChange: setSelected } : undefined}
        />
      )}
      {adding && (
        <AddControlDialog
          portfolioItemId={item.id}
          onClose={() => setAdding(false)}
          onCreated={openControl}
        />
      )}
      {planning && (
        <AddToPlanDialog
          portfolioItemId={item.id}
          tests={ticked.map((control) => ({
            portfolioItem: control.portfolioItem,
            controls: [control.id],
          }))}
          onAdded={() => {
            setSelected([])
            setPlanning(false)
          }}
          onClose={() => setPlanning(false)}
        />
      )}
      {deleting && (
        <DeleteControlsDialog
          controls={ticked}
          onDone={(done) =>
            setSelected((current) => current.filter((id) => !done.some((control) => control.id === id)))
          }
          onClose={() => setDeleting(false)}
        />
      )}
      {Number(rowId) > 0 && (
        <ControlDrawer
          key={rowId}
          controlId={Number(rowId)}
          viewedFromItemId={item.id}
          onClose={() => navigate(`${base}${query}`)}
        />
      )}
    </div>
  )
}
