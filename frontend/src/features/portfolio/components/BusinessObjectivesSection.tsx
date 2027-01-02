import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/features/organization/components/ConfirmDialog'
import { ListState } from '@/features/organization/components/ListState'
import {
  OBJECTIVE_CRITICALITY_LABELS,
  useBusinessObjectives,
  useDeleteObjective,
  useReorderObjectives,
  type BusinessObjective,
} from '@/features/portfolio/api/business-objectives'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'
import { errorMessage } from '@/lib/error-message'
import { ownerLabel } from '@/lib/owner-label'
import { BusinessObjectivesFormDialog } from './BusinessObjectivesFormDialog'

export function BusinessObjectivesSection({
  item,
  canEdit,
}: {
  item: PortfolioItem
  canEdit: boolean
}) {
  const { t } = useTranslation(['portfolio', 'common'])
  const [editing, setEditing] = useState<BusinessObjective | 'new' | null>(null)
  const [deleting, setDeleting] = useState<BusinessObjective | null>(null)
  const { data: objectives, error } = useBusinessObjectives(item.id)
  const reorder = useReorderObjectives()
  const remove = useDeleteObjective()

  if (!objectives) return <ListState error={error} />
  const own = objectives.filter((objective) => objective.portfolioItem === item.id)
  const inherited = objectives.filter((objective) => objective.portfolioItem !== item.id)

  const move = (from: number, to: number) => {
    const ordered = [...own]
    ordered.splice(to, 0, ...ordered.splice(from, 1))
    reorder.mutate(ordered, { onError: (moveError) => toast.error(errorMessage(moveError)) })
  }

  return (
    <section className="space-y-2 text-sm">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">{t('businessObjectivesSection.businessObjectives', { count: objectives.length })}</h3>
        {canEdit && (
          <Button size="sm" variant="outline" onClick={() => setEditing('new')}>
            <Plus className="mr-1 h-4 w-4" />
            {t('businessObjectivesSection.objective')}
          </Button>
        )}
      </div>
      {objectives.length === 0 && (
        <p className="text-muted-foreground">
          {t('businessObjectivesSection.noneYetThreatsAndRisksAre')}
        </p>
      )}
      <ul className="divide-y">
        {own.map((objective, index) => (
          <ObjectiveRow key={objective.id} objective={objective}>
            {canEdit && objective.canEdit && (
              <div className="flex shrink-0">
                <IconButton
                  label={t('businessObjectivesSection.moveUp', { name: objective.name })}
                  disabled={index === 0 || reorder.isPending}
                  onClick={() => move(index, index - 1)}
                >
                  <ArrowUp className="h-4 w-4" />
                </IconButton>
                <IconButton
                  label={t('businessObjectivesSection.moveDown', { name: objective.name })}
                  disabled={index === own.length - 1 || reorder.isPending}
                  onClick={() => move(index, index + 1)}
                >
                  <ArrowDown className="h-4 w-4" />
                </IconButton>
                <IconButton label={t('businessObjectivesSection.edit', { name: objective.name })} onClick={() => setEditing(objective)}>
                  <Pencil className="h-4 w-4" />
                </IconButton>
                <IconButton
                  label={t('businessObjectivesSection.delete', { name: objective.name })}
                  onClick={() => setDeleting(objective)}
                >
                  <Trash2 className="h-4 w-4" />
                </IconButton>
              </div>
            )}
          </ObjectiveRow>
        ))}
        {inherited.map((objective) => (
          <ObjectiveRow key={objective.id} objective={objective}>
            <span className="shrink-0 text-muted-foreground">{t('businessObjectivesSection.from', { itemName: objective.itemName })}</span>
          </ObjectiveRow>
        ))}
      </ul>
      {editing && (
        <BusinessObjectivesFormDialog
          itemId={item.id}
          objective={editing === 'new' ? undefined : editing}
          nextOrder={own.length}
          onClose={() => setEditing(null)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={t('businessObjectivesSection.deleteThisObjective')}
          description={t('businessObjectivesSection.threatsAndRisksThatPointTo', { name: deleting.name })}
          confirmLabel={t('common:delete')}
          isPending={remove.isPending}
          error={remove.error}
          onConfirm={() => remove.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}
          onClose={() => {
            remove.reset()
            setDeleting(null)
          }}
        />
      )}
    </section>
  )
}

/** "2 risks · 4 threats in Wallet API" */
function tracedFrom({ tracedFrom: { risks, threats } }: BusinessObjective): string {
  const parts = threats.map(({ itemName, count }) =>
    i18n.t('portfolio:businessObjectivesSection.threatsIn', { count, itemName })
  )
  if (risks > 0) parts.unshift(i18n.t('portfolio:businessObjectivesSection.risks', { count: risks }))
  return parts.join(' · ') || i18n.t('portfolio:businessObjectivesSection.nothingYet')
}

function ObjectiveRow({
  objective,
  children,
}: {
  objective: BusinessObjective
  children: ReactNode
}) {
  const { t } = useTranslation('portfolio')
  return (
    <li className="flex items-start justify-between gap-2 py-2">
      <div className="min-w-0 space-y-1">
        <p className="font-medium">
          {objective.name}{' '}
          {objective.criticality && (
            <Badge variant="secondary">
              {OBJECTIVE_CRITICALITY_LABELS[objective.criticality]}
            </Badge>
          )}
        </p>
        {objective.description && (
          <p className="whitespace-pre-wrap text-muted-foreground">{objective.description}</p>
        )}
        <p className="text-muted-foreground">{t('objectiveRow.tracedFrom', { tracedFrom: tracedFrom(objective) })}</p>
        {ownerLabel(objective) && (
          <p className="text-muted-foreground">{t('objectiveRow.owner', { ownerLabel: ownerLabel(objective) })}</p>
        )}
      </div>
      {children}
    </li>
  )
}

function IconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </Button>
  )
}
