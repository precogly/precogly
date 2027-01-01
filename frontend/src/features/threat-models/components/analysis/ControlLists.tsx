import { useDeferredValue, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ControlStatusBadge, VerificationBadge } from '@/components/shared/StatusBadges'
import type { Control } from '@/features/verifications/types/control'
import { errorMessage } from '@/lib/error-message'
import { cn } from '@/lib/utils'
import { formatDate } from '@/lib/format'
import type { ControlSummary } from '@/types/verification'
import { useCountermeasureLibrary, useDismissSuggestion } from '../../api/threats'
import type { LibraryCountermeasure, SuggestedControl, Threat } from '../../types/threat'
import { controlFor, linkableControls, satisfiesText } from './controls-for-threat'

/** "Verified · evidence from Nov 12, 2026" */
export function ControlVerification({ control }: { control: ControlSummary }) {
  const { t } = useTranslation('threat-models')
  return (
    <span className="inline-flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
      <VerificationBadge verification={control.verification} />
      {control.evidenceFrom && t('controlVerification.evidenceFrom', { date: formatDate(control.evidenceFrom) })}
    </span>
  )
}

function SearchList({
  label,
  value,
  onSearch,
  isLoading,
  emptyText,
  isEmpty,
  children,
}: {
  label: string
  value: string
  onSearch: (search: string) => void
  isLoading: boolean
  isEmpty: boolean
  emptyText: string
  children: ReactNode
}) {
  return (
    <div className="space-y-2">
      <Input
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(event) => onSearch(event.target.value)}
        onKeyDown={(event) => event.key === 'Enter' && event.preventDefault()}
      />
      <div className="h-64 overflow-y-auto rounded-md border">
        {isLoading ? (
          <Loader2 className="mx-auto my-10 h-5 w-5 animate-spin text-muted-foreground" />
        ) : isEmpty ? (
          <p className="p-6 text-center text-sm text-muted-foreground">{emptyText}</p>
        ) : (
          children
        )}
      </div>
    </div>
  )
}

export function LinkableControlList({
  itemId,
  itemName,
  controls,
  isLoading,
  linkedIds,
  suggestions,
  picked,
  onPick,
}: {
  itemId: number
  itemName: string
  controls: Control[]
  isLoading: boolean
  linkedIds: number[]
  suggestions: SuggestedControl[]
  picked: number[]
  onPick: (ids: number[]) => void
}) {
  const { t } = useTranslation(['threat-models', 'common'])
  const [search, setSearch] = useState('')
  const rows = linkableControls(controls, linkedIds, suggestions, search)
  return (
    <SearchList
      label={t('linkableControlList.searchSControls', { itemName })}
      value={search}
      onSearch={setSearch}
      isLoading={isLoading}
      isEmpty={rows.length === 0}
      emptyText={
        search ? t('linkableControlList.noControlMatches') : t('linkableControlList.noOtherControlsYetAddOne')
      }
    >
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-8" />
            <TableHead>{t('common:control')}</TableHead>
            <TableHead>{t('linkableControlList.item')}</TableHead>
            <TableHead>{t('linkableControlList.implementationStatus')}</TableHead>
            <TableHead>{t('linkableControlList.verification')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map(({ control, suggested }) => (
            <TableRow key={control.id}>
              <TableCell>
                <Checkbox
                  id={`link-control-${control.id}`}
                  checked={picked.includes(control.id)}
                  onCheckedChange={(checked) =>
                    onPick(
                      checked ? [...picked, control.id] : picked.filter((id) => id !== control.id)
                    )
                  }
                />
              </TableCell>
              <TableCell className="whitespace-normal">
                <label htmlFor={`link-control-${control.id}`}>
                  {control.displayNumber} {control.name}
                  {suggested && (
                    <Badge variant="outline" className="ml-2">
                      {t('linkableControlList.suggested')}
                    </Badge>
                  )}
                </label>
              </TableCell>
              <TableCell className="whitespace-normal">
                {control.itemName}
                {control.portfolioItem !== itemId && (
                  <span className="ml-1 text-xs text-muted-foreground">{t('linkableControlList.inherited')}</span>
                )}
              </TableCell>
              <TableCell>
                <ControlStatusBadge status={control.status} />
              </TableCell>
              <TableCell className="whitespace-normal">
                <ControlVerification control={control} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </SearchList>
  )
}

/** The countermeasures the library has for this threat; searching looks
 *  through all of the item's packs. */
export function CountermeasureList({
  threat,
  controls,
  suggestions,
  picked,
  onPick,
}: {
  threat: Threat
  controls: Control[]
  suggestions: SuggestedControl[]
  picked: LibraryCountermeasure | null
  onPick: (countermeasure: LibraryCountermeasure) => void
}) {
  const { t } = useTranslation('threat-models')
  const [typed, setTyped] = useState('')
  const search = useDeferredValue(typed.trim())
  const library = useCountermeasureLibrary(String(threat.threatModel), search)
  const dismiss = useDismissSuggestion()
  const suggestedIds = new Set(suggestions.map(({ countermeasure }) => countermeasure.id))
  const rows = search ? (library.data ?? []) : suggestions.map(({ countermeasure }) => countermeasure)

  return (
    <SearchList
      label={t('countermeasureList.searchAllTheItemsPacks')}
      value={typed}
      onSearch={setTyped}
      isLoading={search !== '' && library.isLoading}
      isEmpty={rows.length === 0}
      emptyText={
        search
          ? t('countermeasureList.nothingInTheItemsPacksMatches')
          : t('countermeasureList.theLibrarySuggestsNothingMoreFor')
      }
    >
      <ul className="divide-y">
        {rows.map((countermeasure) => {
          const existing = controlFor(countermeasure, controls)
          return (
            <li
              key={countermeasure.id}
              className={cn('p-2 text-sm', picked?.id === countermeasure.id && 'bg-muted')}
            >
              <button
                type="button"
                aria-pressed={picked?.id === countermeasure.id}
                className="w-full text-left font-medium"
                title={countermeasure.description}
                onClick={() => onPick(countermeasure)}
              >
                {countermeasure.name}
              </button>
              <p className="flex flex-wrap gap-x-1 text-xs text-muted-foreground">
                {[
                  countermeasure.sourcePackName,
                  satisfiesText(countermeasure),
                  existing && t('countermeasureList.already', { displayNumber: existing.displayNumber }),
                ]
                  .filter(Boolean)
                  .join(' · ')}
                {suggestedIds.has(countermeasure.id) && (
                  <button
                    type="button"
                    className="hover:underline"
                    onClick={() =>
                      dismiss.mutate(
                        { threat: threat.id, countermeasureLibrary: countermeasure.id },
                        { onError: (error) => toast.error(errorMessage(error)) }
                      )
                    }
                  >
                    {t('countermeasureList.notRelevant')}
                  </button>
                )}
              </p>
            </li>
          )
        })}
      </ul>
    </SearchList>
  )
}
