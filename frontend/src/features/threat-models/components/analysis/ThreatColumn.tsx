import { useState, type ReactNode, type RefCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronRight } from 'lucide-react'
import { SortableList } from '@/components/shared/SortableList'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { cn } from '@/lib/utils'
import { isActiveThreat } from '@/types/triage'
import type { Threat } from '../../types/threat'
import { ThreatCard } from './ThreatCard'

/** The threats of one place or abuse case, and those that were set aside. */
export function ThreatColumn({
  threats,
  elsewhereNote,
  openId,
  onOpen,
  canEdit,
  onReorder,
  action,
  emptyText,
}: {
  threats: Threat[]
  /** "on API Gateway" for a threat that sits below the selected place. */
  elsewhereNote?: (threat: Threat) => string | null
  openId: number | null
  onOpen: (id: number | null) => void
  canEdit: boolean
  onReorder?: (orderedIds: number[]) => void
  action?: (threat: Threat) => ReactNode
  emptyText: string
}) {
  const active = threats.filter((threat) => isActiveThreat(threat.triageStatus))
  const setAside = threats.filter((threat) => !isActiveThreat(threat.triageStatus))
  const isHere = (threat: Threat) => !elsewhereNote?.(threat)
  const here = active.filter(isHere)
  const below = active.filter((threat) => !isHere(threat))
  const canReorder = canEdit && onReorder !== undefined && here.length > 1

  const card = (threat: Threat, dragHandleRef?: RefCallback<HTMLElement>) => (
    <ThreatCard
      key={threat.id}
      threat={threat}
      canEdit={canEdit}
      isOpen={threat.id === openId}
      onOpen={() => onOpen(threat.id === openId ? null : threat.id)}
      placeNote={elsewhereNote?.(threat)}
      isAtPlace={elsewhereNote !== undefined}
      dragHandleRef={dragHandleRef}
      action={action?.(threat)}
    />
  )

  if (threats.length === 0) {
    return <p className="py-8 text-center text-sm text-muted-foreground">{emptyText}</p>
  }
  return (
    <div className="space-y-1">
      {canReorder ? (
        <SortableList
          items={here}
          getItemId={({ id }) => id}
          renderItem={(threat, dragHandleRef) => <div className="pb-1">{card(threat, dragHandleRef)}</div>}
          onReorder={(ordered) => onReorder(ordered.map(({ id }) => id))}
        />
      ) : (
        here.map((threat) => card(threat))
      )}
      {below.map((threat) => card(threat))}
      {setAside.length > 0 && (
        <SetAside
          count={setAside.length}
          startsOpen={setAside.some(({ id }) => id === openId)}
        >
          {setAside.map((threat) => card(threat))}
        </SetAside>
      )}
    </div>
  )
}

function SetAside({
  count,
  startsOpen,
  children,
}: {
  count: number
  startsOpen: boolean
  children: ReactNode
}) {
  const { t } = useTranslation('threat-models')
  const [open, setOpen] = useState(startsOpen)
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger className="flex items-center gap-1 text-sm text-muted-foreground">
        <ChevronRight className={cn('h-4 w-4 transition-transform', open && 'rotate-90')} />
        {t('setAside.setAside', { count })}
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-1 space-y-1">{children}</CollapsibleContent>
    </Collapsible>
  )
}
