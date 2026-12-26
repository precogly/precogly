import { useState } from 'react'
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
  { key: 'number', label: 'Threat' },
  { key: 'place', label: 'Where' },
  { key: 'severity', label: 'Severity' },
  { key: 'triage', label: 'Triage' },
  { key: 'status', label: 'Status' },
]

export function ThreatTable({
  threats,
  onOpen,
}: {
  threats: Threat[]
  onOpen: (threat: Threat) => void
}) {
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<ThreatSort>({ by: 'number', descending: false })
  const rows = sortThreats(visibleThreats(threats, search), sort)
  const Arrow = sort.descending ? ArrowDown : ArrowUp

  return (
    <div className="flex h-full flex-col gap-2">
      <Input
        className="max-w-sm shrink-0"
        aria-label="Search threats"
        placeholder="Search, such as T7 or a name"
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
              <TableHead>Taxonomies</TableHead>
              <TableHead>Controls</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((threat) => (
              <TableRow key={threat.id} data-threat-number={threat.displayNumber}>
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
                    <span className="text-muted-foreground">Set aside</span>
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
                  {threats.length === 0 ? 'No threats yet.' : 'No threat matches.'}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
