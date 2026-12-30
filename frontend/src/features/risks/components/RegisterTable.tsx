import { useTranslation } from 'react-i18next'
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
import { formatDate } from '@/lib/format'
import { SEVERITY_LABELS } from '@/types/severity'
import { riskPath } from '../lib/views'
import type { Risk } from '../types/risk'
import { ResponseSummary } from './ResponseSummary'

export function RegisterTable({ risks }: { risks: Risk[] }) {
  const { t } = useTranslation(['risks', 'common'])
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t('registerTable.risk')}</TableHead>
          <TableHead>{t('registerTable.item')}</TableHead>
          <TableHead>{t('registerTable.threatens')}</TableHead>
          <TableHead>{t('registerTable.inherent')}</TableHead>
          <TableHead>{t('registerTable.residual')}</TableHead>
          <TableHead>{t('registerTable.target')}</TableHead>
          <TableHead>{t('registerTable.response')}</TableHead>
          <TableHead>{t('common:owner')}</TableHead>
          <TableHead>{t('registerTable.lastAssessed')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {risks.map((risk) => {
          const assessed = risk.lastAssessed
          return (
            <TableRow key={risk.id}>
              <TableCell className="whitespace-normal">
                <Link to={riskPath(risk.portfolioItem, risk.id)} className="font-medium underline">
                  {risk.name}
                </Link>
              </TableCell>
              <TableCell>{risk.itemName}</TableCell>
              <TableCell className="whitespace-normal">
                {risk.businessObjectives.map((objective) => objective.name).join(' · ')}
              </TableCell>
              <TableCell>
                <SeverityBadge severity={risk.inherent.level} />
              </TableCell>
              <TableCell>
                <SeverityBadge severity={risk.residual.level} />
                {assessed?.residualLevel && assessed.residualLevel !== risk.residual.level && (
                  <span className="block text-xs text-muted-foreground">
                    {t('registerTable.was', { severity: SEVERITY_LABELS[assessed.residualLevel] })}
                  </span>
                )}
              </TableCell>
              <TableCell>
                {risk.targetLevel && <SeverityBadge severity={risk.targetLevel} />}
              </TableCell>
              <TableCell>
                <ResponseSummary responses={risk.responses} />
              </TableCell>
              <TableCell>{ownerLabel(risk)}</TableCell>
              <TableCell>
                {assessed ? (
                  <>
                    {formatDate(assessed.approvedAt)}
                    {assessed.nextReview && (
                      <span className="block text-xs text-muted-foreground">
                        {t('registerTable.next', { date: formatDate(assessed.nextReview) })}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-muted-foreground">{t('registerTable.never')}</span>
                )}
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
