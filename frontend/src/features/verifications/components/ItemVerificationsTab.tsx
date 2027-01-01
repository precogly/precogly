import i18n from '@/i18n'
import { Navigate, useNavigate } from 'react-router-dom'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ScopeSelector } from '@/features/portfolio/components/ScopeSelector'
import { useItemScope } from '@/features/portfolio/lib/use-item-scope'
import type { ItemTabProps } from '@/features/portfolio/types/portfolio'
import { ControlsView } from './controls/ControlsView'
import { PlansView } from './plans/PlansView'
import { RequirementsView } from './requirements/RequirementsView'

const VIEWS = [
  { id: 'requirements', get label() { return i18n.t('verifications:views.requirements') }, Content: RequirementsView },
  { id: 'controls', get label() { return i18n.t('verifications:views.controls') }, Content: ControlsView },
  { id: 'plans', get label() { return i18n.t('verifications:views.plans') }, Content: PlansView },
]

export function ItemVerificationsTab({ item, view, rowId }: ItemTabProps) {
  const navigate = useNavigate()
  const itemScope = useItemScope(item)
  const current = VIEWS.find((candidate) => candidate.id === view)

  if (!current) {
    return <Navigate to={`/portfolio/${item.id}/verifications/requirements`} replace />
  }

  return (
    <div className="space-y-4">
      {itemScope.applies && (
        <ScopeSelector
          orgUnits={itemScope.orgUnits}
          scope={itemScope.scope}
          onChange={itemScope.dropLinkedScope}
        />
      )}
      <Tabs
        value={current.id}
        activationMode="manual"
        onValueChange={(next) => navigate(`/portfolio/${item.id}/verifications/${next}`)}
      >
        <TabsList>
          {VIEWS.map(({ id, label }) => (
            <TabsTrigger key={id} value={id}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <current.Content item={item} rowId={rowId} />
    </div>
  )
}
