import { Fragment } from 'react'
import { Link } from 'react-router-dom'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'
import { REQUIREMENT_STATUS_LABELS, type Requirement } from '../../types/requirement'
import { requirementLabel } from '../format'
import { countsText, type RequirementGroup } from './requirement-list'
import { RequirementStatusBadge } from './RequirementStatusBadge'

export function RequirementTable({
  groups,
  item,
  rolledUp,
  hrefOf,
  selection,
}: {
  groups: RequirementGroup[]
  item: PortfolioItem
  /** Each row counts the items below. */
  rolledUp: boolean
  hrefOf: (requirement: Requirement) => string
  /** For "Add to plan". Without it there are no tick boxes. */
  selection?: { selected: number[]; onChange: (selected: number[]) => void }
}) {
  const columnCount = (selection ? 1 : 0) + 4

  return (
    <Table>
      <TableHeader>
        <TableRow>
          {selection && <TableHead className="w-8" />}
          <TableHead>Requirement</TableHead>
          <TableHead>Source</TableHead>
          <TableHead>{rolledUp ? 'Status across items' : 'Controls'}</TableHead>
          <TableHead>{rolledUp ? 'Items' : 'Status'}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {groups.map((group) => (
          <Fragment key={group.key}>
            <TableRow>
              <TableCell colSpan={columnCount} className="bg-muted font-medium">
                {group.label} ({group.requirements.length})
              </TableCell>
            </TableRow>
            {group.requirements.map((requirement) => (
              <TableRow key={requirement.id}>
                {selection && (
                  <TableCell>
                    <Checkbox
                      aria-label={`Select ${requirement.code}`}
                      disabled={
                        !!requirement.closedAt ||
                        !requirement.status ||
                        requirement.status === 'not-applicable'
                      }
                      checked={selection.selected.includes(requirement.id)}
                      onCheckedChange={(checked) =>
                        selection.onChange(
                          checked === true
                            ? [...selection.selected, requirement.id]
                            : selection.selected.filter((id) => id !== requirement.id)
                        )
                      }
                    />
                  </TableCell>
                )}
                <TableCell className="whitespace-normal">
                  <Link
                    className="text-primary underline-offset-4 hover:underline"
                    to={hrefOf(requirement)}
                  >
                    {requirementLabel({
                      code: requirement.code,
                      framework: requirement.frameworkName,
                    })}{' '}
                    {requirement.name}
                  </Link>
                  {!requirement.name && (
                    <p className="line-clamp-2 text-muted-foreground">{requirement.description}</p>
                  )}
                </TableCell>
                <TableCell className="whitespace-normal">
                  <SourceText requirement={requirement} item={item} />
                </TableCell>
                {rolledUp ? (
                  <>
                    <TableCell className="whitespace-normal">
                      {requirement.closedAt
                        ? 'Closed'
                        : countsText(requirement.statuses.map((entry) => entry.status))}
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      <ItemsBehind requirement={requirement} />
                    </TableCell>
                  </>
                ) : (
                  <>
                    <TableCell className="whitespace-normal">
                      {requirement.controls.length === 0
                        ? '-'
                        : requirement.controls
                            .map(
                              (control) =>
                                `${control.displayNumber}${control.ownedByItem === item.id ? '' : ' (inherited)'}`
                            )
                            .join(' · ')}
                    </TableCell>
                    <TableCell>
                      {requirement.closedAt ? (
                        <span className="text-muted-foreground">Closed</span>
                      ) : (
                        requirement.status && (
                          <RequirementStatusBadge status={requirement.status} />
                        )
                      )}
                    </TableCell>
                  </>
                )}
              </TableRow>
            ))}
          </Fragment>
        ))}
      </TableBody>
    </Table>
  )
}

function SourceText({ requirement, item }: { requirement: Requirement; item: PortfolioItem }) {
  const owningItem = item.path?.find(
    (above) => above.id === (requirement.portfolioItem ?? requirement.frameworkFromItem?.id)
  )
  const source = {
    framework: 'Requirement set',
    written: 'Written',
    threat: 'Threat',
    test: 'Test',
  }[requirement.source]
  const addresses = requirement.threats.map((threat) => threat.displayNumber).join(', ')
  const optedOutOn = requirement.optOuts.find((optOut) => optOut.state === 'approved')?.itemName

  return (
    <>
      {source}
      <span className="block text-xs text-muted-foreground">
        {[
          (requirement.source === 'threat' || requirement.source === 'test') &&
            requirement.sourceLabel,
          requirement.source !== 'threat' && addresses && `addresses ${addresses}`,
          owningItem && `inherited from ${owningItem.name}`,
          optedOutOn && `opted out on ${optedOutOn}`,
        ]
          .filter(Boolean)
          .join(' · ')}
      </span>
    </>
  )
}

/** Which items are behind each status that needs work. */
function ItemsBehind({ requirement }: { requirement: Requirement }) {
  return (
    <>
      {(['failing', 'no-control', 'not-checked'] as const).map((status) => {
        const entries = requirement.statuses.filter((entry) => entry.status === status)
        if (entries.length === 0) return null
        return (
          <span key={status} className="block">
            {REQUIREMENT_STATUS_LABELS[status]}:{' '}
            {entries.map((entry, position) => {
              const failing = requirement.controls
                .filter(
                  (control) =>
                    control.portfolioItem === entry.portfolioItem &&
                    control.verification === 'failing'
                )
                .map((control) => control.displayNumber)
              return (
                <Fragment key={entry.portfolioItem}>
                  {position > 0 && ', '}
                  <Link
                    className="underline-offset-4 hover:underline"
                    to={`/portfolio/${entry.portfolioItem}/verifications/requirements/${requirement.id}`}
                  >
                    {entry.itemName}
                  </Link>
                  {status === 'failing' && failing.length > 0 && ` (${failing.join(', ')})`}
                </Fragment>
              )
            })}
          </span>
        )
      })}
    </>
  )
}
