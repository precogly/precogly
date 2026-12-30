import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { SeverityBadge, VerificationBadge } from '@/components/shared/StatusBadges'
import { TaxonomyBadges } from '@/components/shared/TaxonomyBadges'
import { NumberBadge } from '@/features/dfd-editor/components/threat-analysis/NumberBadge'
import { ThreatStatusBadge } from '@/features/dfd-editor/components/threat-analysis/ThreatStatusBadge'
import { TRIAGE_STATUSES } from '@/types/triage'
import type { Threat } from '../../types/threat'
import { placesOf, sortThreats, visibleThreats, type ThreatSort } from './threat-table'

const COLUMNS: Array<{ key: ThreatSort['by']; label: string }> = [
  { key: 'number', get label() { return i18n.t('threat-models:columns.number') } },
  { key: 'place', get label() { return i18n.t('threat-models:columns.place') } },
  { key: 'severity', get label() { return i18n.t('threat-models:columns.severity') } },
  { key: 'triage', get label() { return i18n.t('threat-models:columns.triage') } },
  { key: 'status', get label() { return i18n.t('threat-models:columns.status') } },
]

export function ThreatTable({
  threats,
  openId,
  onOpen,
}: {
  threats: Threat[]
  /** The threat that is open in the other views: its row is marked. */
  openId: number | null
  onOpen: (threat: Threat) => void
}) {
  const { t } = useTranslation(['threat-models', 'common'])
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<ThreatSort>({ by: 'number', descending: false })
  const rows = sortThreats(visibleThreats(threats, search), sort)
  const openRow = useRef<HTMLTableRowElement>(null)
  useEffect(() => {
    openRow.current?.scrollIntoView({ block: 'nearest' })
  }, [])
  const Arrow = sort.descending ? ArrowDown : ArrowUp

  return (
    <div className="flex h-full flex-col gap-2">
      <Input
        className="max-w-sm shrink-0"
        aria-label={t('threatTable.searchThreats')}
        placeholder={t('threatTable.searchSuchAsT7OrA')}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      <div className="min-h-0 flex-1 overflow-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              {COLUMNS.map(({ key, label }) => (
                <TableHead
                  key={key}
                  aria-sort={sort.by !== key ? 'none' : sort.descending ? 'descending' : 'ascending'}
                >
                  <button
                    type="button"
                    className="inline-flex items-center gap-1"
                    onClick={() =>
                      setSort({
                        by: key,
                        // The first click shows the worst first.
                        descending: sort.by === key ? !sort.descending : key === 'severity',
                      })
                    }
                  >
                    {label}
                    {sort.by === key && <Arrow className="h-3 w-3" />}
                  </button>
                </TableHead>
              ))}
              <TableHead>{t('threatTable.taxonomies')}</TableHead>
              <TableHead>{t('common:controls')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((threat) => (
              <TableRow
                key={threat.id}
                ref={threat.id === openId ? openRow : undefined}
                data-threat-number={threat.displayNumber}
                data-state={threat.id === openId ? 'selected' : undefined}
                aria-current={threat.id === openId || undefined}
              >
                <TableCell className="whitespace-normal">
                  <button
                    type="button"
                    className="flex items-start gap-2 text-left font-medium hover:underline"
                    onClick={() => onOpen(threat)}
                  >
                    <NumberBadge number={threat.displayNumber} />
                    {threat.name}
                  </button>
                </TableCell>
                <TableCell className="whitespace-normal">{placesOf(threat)}</TableCell>
                <TableCell>
                  <SeverityBadge severity={threat.shownSeverity} />
                </TableCell>
                <TableCell>
                  {TRIAGE_STATUSES.find(({ value }) => value === threat.triageStatus)?.label}
                </TableCell>
                <TableCell>
                  {threat.status ? (
                    <ThreatStatusBadge status={threat.status} />
                  ) : (
                    <span className="text-muted-foreground">{t('threatTable.setAside')}</span>
                  )}
                </TableCell>
                <TableCell>
                  <TaxonomyBadges entries={threat.taxonomyEntries} maxVisible={3} size="sm" />
                </TableCell>
                <TableCell className="whitespace-normal">
                  <div className="flex flex-wrap gap-2">
                    {threat.controls.map(({ id, control }) => (
                      <span key={id} className="inline-flex items-center gap-1" title={control.name}>
                        <NumberBadge number={control.displayNumber} />
                        <VerificationBadge verification={control.verification} />
                      </span>
                    ))}
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">
                  {threats.length === 0 ? t('threatTable.noThreatsYet') : t('threatTable.noThreatMatches')}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
