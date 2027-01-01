/** What still needs work, what blocks, and what was set aside. */

import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
import { Link } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { SeverityBadge } from '@/components/shared/StatusBadges'
import { TRIAGE_STATUSES } from '@/types/triage'
import type { ModelCheck, SetAsideThreat } from '@/features/threat-models/types/core'

const EFFECTS: Record<ModelCheck['effect'], { label: string; variant: 'destructive' | 'secondary' | 'outline' }> = {
  blocks: { get label() { return i18n.t('threat-models:effects.blocks') }, variant: 'destructive' },
  listed: { get label() { return i18n.t('threat-models:effects.listed') }, variant: 'secondary' },
  info: { get label() { return i18n.t('threat-models:effects.info') }, variant: 'outline' },
}

function threatPath(threatModelId: string, displayNumber: string): string {
  return `/threat-models/${threatModelId}/threats/${displayNumber}`
}

export function CheckLinks({ threatModelId, check }: { threatModelId: string; check: ModelCheck }) {
  const links = [
    ...check.threats.map((threat) => ({
      ...threat,
      to: threatPath(threatModelId, threat.displayNumber),
    })),
    ...check.controls.map((control) => ({ ...control, to: `/controls/${control.displayNumber}` })),
  ]
  return links.map((row) => (
    <Link key={row.to} to={row.to} title={row.name} className="mr-2 text-sm underline">
      {row.displayNumber}
    </Link>
  ))
}

export function ChecksList({ threatModelId, checks }: { threatModelId: string; checks: ModelCheck[] }) {
  const { t } = useTranslation('threat-models')
  if (checks.length === 0) return <p className="text-sm text-muted-foreground">{t('checksList.nothingToList')}</p>
  const blocksFirst = [...checks].sort(
    (first, second) => Number(second.effect === 'blocks') - Number(first.effect === 'blocks')
  )
  return (
    <ul className="space-y-2">
      {blocksFirst.map((check) => (
        <li key={check.kind} className="flex flex-wrap items-baseline gap-2">
          <Badge variant={EFFECTS[check.effect].variant}>{EFFECTS[check.effect].label}</Badge>
          <span className="text-sm">{check.message}</span>
          <span>
            <CheckLinks threatModelId={threatModelId} check={check} />
          </span>
        </li>
      ))}
    </ul>
  )
}

export function SetAsideTable({ threats }: { threats: SetAsideThreat[] }) {
  const { t } = useTranslation(['threat-models', 'common'])
  if (threats.length === 0) return null
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t('setAsideTable.setAside')}</TableHead>
          <TableHead>{t('common:severity')}</TableHead>
          <TableHead>{t('setAsideTable.decision')}</TableHead>
          <TableHead>{t('setAsideTable.reason')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {threats.map((threat) => (
          <TableRow key={threat.id}>
            <TableCell className="whitespace-normal">
              {threat.displayNumber} {threat.name}
            </TableCell>
            <TableCell>
              <SeverityBadge severity={threat.severity} />
            </TableCell>
            <TableCell>
              {TRIAGE_STATUSES.find((status) => status.value === threat.decision)?.label}
            </TableCell>
            <TableCell className="whitespace-normal">{threat.reason || t('setAsideTable.noReasonGiven')}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
