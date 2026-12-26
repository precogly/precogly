import { SeverityBadge } from '@/components/shared/StatusBadges'
import type { AssessedRisk } from '../lib/assessments'

/** What the approver accepts: the risks above target and the accepted ones. */
export function RiskHighlights({
  aboveTarget,
  accepted,
}: {
  aboveTarget: AssessedRisk[]
  accepted: AssessedRisk[]
}) {
  return (
    <dl className="space-y-3 text-sm">
      <Group label="Above target" risks={aboveTarget} withTarget />
      <Group label="Accepted" risks={accepted} />
    </dl>
  )
}

function Group({
  label,
  risks,
  withTarget,
}: {
  label: string
  risks: AssessedRisk[]
  withTarget?: boolean
}) {
  return (
    <div>
      <dt className="font-medium">{label}</dt>
      <dd>
        {risks.length === 0 ? (
          <span className="text-muted-foreground">None</span>
        ) : (
          <ul className="space-y-1">
            {risks.map((risk) => (
              <li key={risk.key} className="flex flex-wrap items-center gap-2">
                {risk.name}
                <SeverityBadge severity={risk.residual} />
                {withTarget && (
                  <>
                    target <SeverityBadge severity={risk.target} />
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </dd>
    </div>
  )
}
