import type { ReactNode } from 'react'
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
  if (count === 0) return 'none'
  const models = [...new Set(risk.threats.map((threat) => threat.threatModelName))]
  return models.length ? `${count} in ${models.join(', ')}` : String(count)
}

export function RiskTable({
  risks,
  action,
}: {
  risks: Risk[]
  /** A button at the end of each row. */
  action?: (risk: Risk) => ReactNode
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Risk</TableHead>
          <TableHead>Threatens</TableHead>
          <TableHead>Threats</TableHead>
          <TableHead>Method</TableHead>
          <TableHead>Inherent</TableHead>
          <TableHead>Residual</TableHead>
          <TableHead>Target</TableHead>
          <TableHead>Response</TableHead>
          <TableHead>Owner</TableHead>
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
                <span className="ml-2 text-muted-foreground">Retired</span>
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
