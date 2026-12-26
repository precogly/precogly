import { Fragment, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ExternalLink } from 'lucide-react'
import { ownerLabel } from '@/lib/owner-label'
import { CONTROL_STATUS_LABELS } from '@/types/verification'
import { CATEGORY_LABELS, type Control, type MitigatedThreat } from '../../types/control'
import { requirementLabel } from '../format'

function threatsByModel(threats: MitigatedThreat[]): MitigatedThreat[][] {
  const models = new Map<number, MitigatedThreat[]>()
  for (const threat of threats) {
    models.set(threat.threatModel, [...(models.get(threat.threatModel) ?? []), threat])
  }
  return [...models.values()]
}

/** What the drawer says about a control, all of it visible without its proof. */
export function ControlFacts({
  control,
  viewedItemId,
}: {
  control: Control
  viewedItemId: number
}) {
  const owner = ownerLabel(control)
  const facts: Array<[string, ReactNode]> = [
    ['Item', control.itemName],
    [
      'Implementation status',
      `${CONTROL_STATUS_LABELS[control.status]}${owner ? ` · owner ${owner}` : ''}`,
    ],
    ['Category', control.category && CATEGORY_LABELS[control.category]],
    ['Implemented by', control.implementedByParties?.join(', ')],
    [
      'Effectiveness',
      control.effectiveness == null ? '' : `${Math.round(control.effectiveness * 100)}%`,
    ],
    ['Library entry', control.countermeasureName],
    [
      'Ticket',
      /^https?:\/\//i.test(control.externalTicketUrl ?? '') && (
        <a
          href={control.externalTicketUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
        >
          {control.externalTicketUrl}
          <ExternalLink className="h-3 w-3" />
        </a>
      ),
    ],
    [
      'Mitigates',
      control.mitigates?.length > 0 &&
        threatsByModel(control.mitigates).map((threats) => (
          <p key={threats[0].threatModel}>
            {threats.map((threat, index) => (
              <Fragment key={threat.link}>
                {index > 0 && ', '}
                <Link
                  title={threat.name}
                  className="underline-offset-4 hover:underline"
                  to={`/threat-models/${threat.threatModel}/threat-analysis?threat=${threat.displayNumber}`}
                >
                  {threat.displayNumber}
                </Link>
              </Fragment>
            ))}{' '}
            in {threats[0].threatModelName}
          </p>
        )),
    ],
    [
      'Satisfies',
      control.satisfies?.length > 0 &&
        control.satisfies.map((requirement) => (
          <p key={requirement.id}>
            <Link
              className="underline-offset-4 hover:underline"
              to={`/portfolio/${viewedItemId}/verifications/requirements/${requirement.id}`}
            >
              {requirementLabel(requirement)} {requirement.name}
            </Link>
          </p>
        )),
    ],
  ]

  return (
    <div className="space-y-3">
      {control.description && (
        <p className="whitespace-pre-wrap text-sm">{control.description}</p>
      )}
      <dl className="grid grid-cols-[10rem_1fr] gap-x-3 gap-y-2 text-sm">
        {facts
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <Fragment key={label}>
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="min-w-0 break-words">{value}</dd>
            </Fragment>
          ))}
      </dl>
    </div>
  )
}
