import { useTranslation } from 'react-i18next'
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
  const { t } = useTranslation('risks')
  return (
    <dl className="space-y-3 text-sm">
      <Group label={t('riskHighlights.aboveTarget')} risks={aboveTarget} withTarget />
      <Group label={t('riskHighlights.accepted')} risks={accepted} />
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
  const { t } = useTranslation(['risks', 'common'])
  return (
    <div>
      <dt className="font-medium">{label}</dt>
      <dd>
        {risks.length === 0 ? (
          <span className="text-muted-foreground">{t('common:none')}</span>
        ) : (
          <ul className="space-y-1">
            {risks.map((risk) => (
              <li key={risk.key} className="flex flex-wrap items-center gap-2">
                {risk.name}
                <SeverityBadge severity={risk.residual} />
                {withTarget && (
                  <>
                    {t('group.target')}{' '}<SeverityBadge severity={risk.target} />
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
