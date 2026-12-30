import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
import { Link } from 'react-router-dom'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { SeverityBadge } from '@/components/shared/StatusBadges'
import { ownerLabel } from '@/lib/owner-label'
import { riskPath } from '../lib/views'
import { METHOD_LABELS, type Risk } from '../types/risk'
import { ResponseSummary } from './ResponseSummary'

function threatSummary(risk: Risk): string {
  const count = risk.threats.length + risk.hiddenThreats
  if (count === 0) return i18n.t('risks:riskTable.none')
  const models = [...new Set(risk.threats.map((threat) => threat.threatModelName))]
  return models.length ? i18n.t('risks:riskTable.in', { count, models: models.join(', ') }) : String(count)
}

export function RiskTable({
  risks,
  action,
}: {
  risks: Risk[]
  /** A button at the end of each row. */
  action?: (risk: Risk) => ReactNode
}) {
  const { t } = useTranslation(['risks', 'common'])
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t('riskTable.risk')}</TableHead>
          <TableHead>{t('riskTable.threatens')}</TableHead>
          <TableHead>{t('common:threats')}</TableHead>
          <TableHead>{t('riskTable.method')}</TableHead>
          <TableHead>{t('riskTable.inherent')}</TableHead>
          <TableHead>{t('riskTable.residual')}</TableHead>
          <TableHead>{t('riskTable.target')}</TableHead>
          <TableHead>{t('riskTable.response')}</TableHead>
          <TableHead>{t('common:owner')}</TableHead>
          {action && <TableHead />}
        </TableRow>
      </TableHeader>
      <TableBody>
        {risks.map((risk) => (
          <TableRow key={risk.id}>
            <TableCell className="whitespace-normal">
              <Link to={riskPath(risk.portfolioItem, risk.id)} className="font-medium underline">
                {risk.name}
              </Link>
              {risk.status === 'retired' && (
                <span className="ml-2 text-muted-foreground">{t('riskTable.retired')}</span>
              )}
            </TableCell>
            <TableCell className="whitespace-normal">
              {risk.businessObjectives.map((objective) => objective.name).join(' · ')}
            </TableCell>
            <TableCell className="whitespace-normal">{threatSummary(risk)}</TableCell>
            <TableCell>{METHOD_LABELS[risk.methodology]}</TableCell>
            <TableCell>
              <SeverityBadge severity={risk.inherent.level} />
            </TableCell>
            <TableCell>
              <SeverityBadge severity={risk.residual.level} />
            </TableCell>
            <TableCell>{risk.targetLevel && <SeverityBadge severity={risk.targetLevel} />}</TableCell>
            <TableCell>
              <ResponseSummary responses={risk.responses} />
            </TableCell>
            <TableCell>{ownerLabel(risk)}</TableCell>
            {action && <TableCell>{action(risk)}</TableCell>}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
