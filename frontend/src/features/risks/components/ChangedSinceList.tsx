import { Link } from 'react-router-dom'
import { SeverityBadge } from '@/components/shared/StatusBadges'
import { riskPath } from '../lib/views'
import type { ChangedRisk } from '../types/risk'

const CHANGE_LABELS: Record<ChangedRisk['change'], string> = {
  changed: 'Changed',
  retired: 'Retired',
  added: 'Added',
}

export function ChangedSinceList({
  itemId,
  changes,
}: {
  itemId: number
  changes: ChangedRisk[]
}) {
  return (
    <ul className="divide-y text-sm">
      {changes.map((change) => (
        <li key={change.risk} className="flex flex-wrap items-center gap-2 py-2">
          <Link to={riskPath(itemId, change.risk)} className="underline">
            {change.name}
          </Link>
          <span className="text-muted-foreground">{CHANGE_LABELS[change.change]}</span>
          {change.residualBefore && change.residualBefore !== change.residualNow && (
            <>
              residual <SeverityBadge severity={change.residualBefore} /> to
            </>
          )}
          <SeverityBadge severity={change.residualNow} />
        </li>
      ))}
    </ul>
  )
}
