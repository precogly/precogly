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
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Risk</TableHead>
          <TableHead>Item</TableHead>
          <TableHead>Threatens</TableHead>
          <TableHead>Inherent</TableHead>
          <TableHead>Residual</TableHead>
          <TableHead>Target</TableHead>
          <TableHead>Response</TableHead>
          <TableHead>Owner</TableHead>
          <TableHead>Last assessed</TableHead>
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
                    was {SEVERITY_LABELS[assessed.residualLevel]}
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
                        next {formatDate(assessed.nextReview)}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-muted-foreground">Never</span>
                )}
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
