import { Trans, useTranslation } from 'react-i18next'
import i18n from '@/i18n'
import { Link } from 'react-router-dom'
import { SeverityBadge } from '@/components/shared/StatusBadges'
import { riskPath } from '../lib/views'
import type { ChangedRisk } from '../types/risk'

const CHANGE_LABELS: Record<ChangedRisk['change'], string> = {
  get changed() {
    return i18n.t('risks:changeLabels.changed')
  },
  get retired() {
    return i18n.t('risks:changeLabels.retired')
  },
  get added() {
    return i18n.t('risks:changeLabels.added')
  },
}

export function ChangedSinceList({
  itemId,
  changes,
}: {
  itemId: number
  changes: ChangedRisk[]
}) {
  const { t } = useTranslation('risks')
  return (
    <ul className="divide-y text-sm">
      {changes.map((change) => (
        <li key={change.risk} className="flex flex-wrap items-center gap-2 py-2">
          <Link to={riskPath(itemId, change.risk)} className="underline">
            {change.name}
          </Link>
          <span className="text-muted-foreground">{CHANGE_LABELS[change.change]}</span>
          {change.residualBefore && change.residualBefore !== change.residualNow ? (
            <Trans
              t={t}
              i18nKey="changedSinceList.residualChanged"
              components={{
                before: <SeverityBadge severity={change.residualBefore} />,
                after: <SeverityBadge severity={change.residualNow} />,
              }}
            />
          ) : (
            <SeverityBadge severity={change.residualNow} />
          )}
        </li>
      ))}
    </ul>
  )
}
