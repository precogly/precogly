import { Link } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { ControlStatusBadge, VerificationBadge } from '@/components/shared/StatusBadges'
import { ownerLabel } from '@/lib/owner-label'
import { formatDate } from '@/lib/format'
import { STOPPED_STATUSES, type Control } from '../../types/control'
import type { Evidence } from '../../types/evidence'
import { personName, requirementLabel } from '../format'

export function ControlTable({
  controls,
  inheritedItemIds,
  awaitingEvidence,
  hrefOf,
  selection,
}: {
  controls: Control[]
  inheritedItemIds: Set<number>
  /** Given when the list is filtered to "awaiting review". */
  awaitingEvidence?: Evidence[]
  hrefOf: (control: Control) => string
  /** Given when controls can be ticked, for a plan or to delete. */
  selection?: { selected: number[]; onChange: (selected: number[]) => void }
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          {selection && <TableHead className="w-8" />}
          <TableHead>Control</TableHead>
          <TableHead>Item</TableHead>
          <TableHead>Implementation status</TableHead>
          <TableHead>Verification</TableHead>
          {awaitingEvidence ? (
            <>
              <TableHead>Evidence awaiting review</TableHead>
              <TableHead>Added by</TableHead>
            </>
          ) : (
            <>
              <TableHead>Satisfies</TableHead>
              <TableHead>Owner</TableHead>
            </>
          )}
        </TableRow>
      </TableHeader>
      <TableBody>
        {controls.map((control) => {
          const waiting = awaitingEvidence?.filter((record) =>
            record.targets.some((target) => target.control === control.id)
          )
          return (
            <TableRow key={control.id}>
              {selection && (
                <TableCell>
                  <Checkbox
                    aria-label={`Select ${control.displayNumber}`}
                    disabled={
                      inheritedItemIds.has(control.portfolioItem) ||
                      STOPPED_STATUSES.includes(control.status)
                    }
                    checked={selection.selected.includes(control.id)}
                    onCheckedChange={(checked) =>
                      selection.onChange(
                        checked === true
                          ? [...selection.selected, control.id]
                          : selection.selected.filter((id) => id !== control.id)
                      )
                    }
                  />
                </TableCell>
              )}
              <TableCell className="whitespace-normal">
                <Link to={hrefOf(control)} className="font-medium hover:underline">
                  {control.displayNumber} {control.name}
                </Link>
              </TableCell>
              <TableCell className="whitespace-normal">
                {control.itemName}
                {inheritedItemIds.has(control.portfolioItem) && (
                  <Badge variant="outline" className="ml-2">
                    inherited
                  </Badge>
                )}
              </TableCell>
              <TableCell>
                <ControlStatusBadge status={control.status} />
              </TableCell>
              <TableCell>
                <VerificationBadge verification={control.verification} />
                {control.optedOutHere && (
                  <span className="ml-1 text-xs text-muted-foreground">here: opted out</span>
                )}
                {control.evidenceFrom && (
                  <p className="text-xs text-muted-foreground">
                    evidence from {formatDate(control.evidenceFrom)}
                  </p>
                )}
              </TableCell>
              {waiting ? (
                <>
                  <TableCell className="max-w-xs whitespace-normal">
                    {waiting.map((record) => (
                      <p key={record.id} className="line-clamp-2">
                        {record.text || record.links[0]?.label || record.links[0]?.url}
                        {record.planName && ` · plan: ${record.planName}`}
                      </p>
                    ))}
                  </TableCell>
                  <TableCell>
                    {waiting.map((record) => (
                      <p key={record.id}>
                        {personName(record.addedBy)}, {formatDate(record.addedAt)}
                      </p>
                    ))}
                  </TableCell>
                </>
              ) : (
                <>
                  <TableCell className="whitespace-normal">
                    {control.satisfies.map(requirementLabel).join(' · ') || '-'}
                  </TableCell>
                  <TableCell>{ownerLabel(control) || '-'}</TableCell>
                </>
              )}
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
