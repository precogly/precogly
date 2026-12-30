import { Fragment, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ownerLabel } from '@/lib/owner-label'
import { CONTROL_STATUS_LABELS } from '@/types/verification'
import { CATEGORY_LABELS, type Control, type MitigatedThreat } from '../../types/control'

function threatsByModel(threats: MitigatedThreat[]): MitigatedThreat[][] {
  const models = new Map<number, MitigatedThreat[]>()
  for (const threat of threats) {
    models.set(threat.threatModel, [...(models.get(threat.threatModel) ?? []), threat])
  }
  return [...models.values()]
}

/** What the drawer says about a control, all of it visible without its proof. */
export function ControlFacts({ control }: { control: Control }) {
  const { t } = useTranslation(['verifications', 'common'])
  const owner = ownerLabel(control)
  const facts: Array<[string, ReactNode]> = [
    [t('controlFacts.item'), control.itemName],
    [
      t('controlFacts.implementationStatus'),
      owner
        ? t('controlFacts.statusAndOwner', { status: CONTROL_STATUS_LABELS[control.status], owner })
        : CONTROL_STATUS_LABELS[control.status],
    ],
    [t('common:category'), control.category && CATEGORY_LABELS[control.category]],
    [t('controlFacts.implementedBy'), control.implementedByParties?.join(', ')],
    [
      t('controlFacts.effectiveness'),
      control.effectiveness == null ? '' : `${Math.round(control.effectiveness * 100)}%`,
    ],
    [t('controlFacts.libraryEntry'), control.countermeasureName],
    [
      t('controlFacts.mitigates'),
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
            {t('controlFacts.in', { threatModelName: threats[0].threatModelName })}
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
